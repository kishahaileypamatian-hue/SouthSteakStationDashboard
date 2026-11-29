<?php
require __DIR__ . '/session.php';
require __DIR__ . '/feedback-file.php';
require __DIR__ . '/feedback-model.php';

try {
    $user = requireActiveUser();
    if ($user['role'] !== 'owner') respond(['message' => 'Only the owner can import feedback.'],403);
    $connection = database();
    $connection->query('SELECT id FROM feedback_import_lock LIMIT 0');
    $connection->query('SELECT result_id FROM sentiment_details LIMIT 0');
    $today = (new DateTimeImmutable('now',new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    if ($_SERVER['REQUEST_METHOD'] === 'GET') respond(['today' => $today,'maxFileBytes' => 8 * 1024 * 1024]);
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: GET, POST');
        respond(['message' => 'Use GET or POST.'],405);
    }
    if (!is_string($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null) || !hash_equals($_SESSION['csrf_token'],$_SERVER['HTTP_X_CSRF_TOKEN'])) respond(['message' => 'Session verification failed. Refresh and retry.'],403);
    $action = $_POST['action'] ?? '';
    $platform = $_POST['platform'] ?? 'import';
    if (!in_array($action,['preview','commit'],true) || !in_array($platform,['import','facebook','website','other'],true)) throw new RuntimeException('Choose a valid import action and feedback source.');
    $upload = $_FILES['file'] ?? null;
    if (!$upload || $upload['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'])) throw new RuntimeException('Select an Excel or CSV file and check PHP upload limits.');
    if ($upload['size'] < 1 || $upload['size'] > 8 * 1024 * 1024) throw new RuntimeException('Choose a non-empty file up to 8 MB.');
    $name = basename($upload['name']);
    if (strlen($name) > 240) throw new RuntimeException('Use a shorter file name.');
    $extension = strtolower(pathinfo($name,PATHINFO_EXTENSION));
    if (!in_array($extension,['csv','xlsx'],true)) throw new RuntimeException('Use .xlsx or a comma-separated UTF-8 .csv file.');
    $hub = (int) $connection->query("SELECT id FROM hubs WHERE code = 'sucat' AND is_active = 1")->fetchColumn();
    if (!$hub) throw new RuntimeException('The Sucat hub is not configured.');
    $products = [];
    foreach ($connection->query("SELECT id,code FROM products WHERE is_active = 1 AND code IN ('ribeye','wagyu')")->fetchAll() as $product) $products[$product['code']] = (int) $product['id'];
    if (count($products) !== 2) throw new RuntimeException('Configure active Ribeye and Wagyu products first.');
    $grid = parseFeedbackGrid(readFeedbackFile($upload['tmp_name'],$extension),$today,$hub);
    $scope = hash('sha256',hash_file('sha256',$upload['tmp_name']) . '|' . $hub . '|' . $platform . '|' . FEEDBACK_MODEL_VERSION);
    if ($action === 'commit') {
        $key = $_POST['previewKey'] ?? '';
        if (!is_string($key) || !hash_equals($scope,$key) || !hash_equals($_SESSION['feedback_preview'] ?? '',$scope)) respond(['message' => 'Preview this file and source again before importing.'],409);
        $connection->beginTransaction();
        $connection->query('SELECT id FROM feedback_import_lock WHERE id = 1 FOR UPDATE')->fetchColumn();
        $statement = $connection->prepare("SELECT id FROM import_batches WHERE dataset_type = 'reviews' AND file_sha256 = ?");
        $statement->execute([$scope]);
        $prior = $statement->fetchColumn();
        if ($prior) {
            $connection->rollBack();
            respond(['message' => 'This file and source were already imported. No duplicates were added.','alreadyImported' => true,'batchId' => (int) $prior]);
        }
    }
    $existing = [];
    $fingerprints = array_values(array_unique(array_column($grid['rows'],'fingerprint')));
    foreach (array_chunk($fingerprints,400) as $chunk) {
        $statement = $connection->prepare('SELECT id,review_fingerprint,keywords FROM customer_reviews WHERE review_fingerprint IN (' . implode(',',array_fill(0,count($chunk),'?')) . ')');
        $statement->execute($chunk);
        foreach ($statement->fetchAll() as $review) {
            $productStatement = $connection->prepare('SELECT p.code FROM review_products rp INNER JOIN products p ON p.id = rp.product_id WHERE rp.review_id = ? ORDER BY p.code');
            $productStatement->execute([$review['id']]);
            $review['products'] = $productStatement->fetchAll(PDO::FETCH_COLUMN);
            $existing[$review['review_fingerprint']] = $review;
        }
    }
    $summary = ['newReviews' => 0,'duplicates' => 0,'conflicts' => 0,'rejected' => 0,'blankRowsSkipped' => $grid['blankRowsSkipped'],'positive' => 0,'neutral' => 0,'negative' => 0,'generalReviews' => 0,'bothProducts' => 0,'needsReview' => 0];
    $seen = [];
    $issues = [];
    $dates = [];
    foreach ($grid['rows'] as &$row) {
        if ($row['status'] === 'rejected') {
            $summary['rejected']++;
        } else {
            $fingerprint = $row['fingerprint'];
            $prior = $existing[$fingerprint] ?? $seen[$fingerprint] ?? null;
            if ($prior) {
                $priorProducts = $prior['products'];
                sort($priorProducts);
                $matching = feedbackNormalize($prior['keywords'] ?? '') === feedbackNormalize($row['keywords']) && $priorProducts === $row['products'];
                $row['status'] = $matching ? 'duplicate' : 'conflict';
                $row['issue'] = $matching ? 'Duplicate review skipped.' : 'Same date, customer and post with different keywords or product assignment. Existing entry preserved.';
                $summary[$matching ? 'duplicates' : 'conflicts']++;
            } else {
                $seen[$fingerprint] = $row;
                $summary['newReviews']++;
                $summary[$row['analysis']['label']]++;
                $summary['needsReview']++;
                if (!$row['products']) $summary['generalReviews']++;
                if (count($row['products']) === 2) $summary['bothProducts']++;
                $dates[] = $row['date'];
            }
        }
        if ($row['issue']) $issues[] = ['sheet' => $row['sheet'],'row' => $row['row'],'status' => $row['status'],'message' => $row['issue']];
    }
    unset($row);
    sort($dates);
    $previewRows = array_map(function ($row) {
        return ['sheet' => $row['sheet'],'row' => $row['row'],'date' => $row['date'] ?? null,'name' => $row['name'] ?? '', 'post' => $row['post'] ?? '', 'products' => $row['products'] ?? [],'status' => $row['status'],'sentiment' => $row['analysis']['label'] ?? null,'reason' => $row['issue'] ?? $row['analysis']['reason'] ?? ''];
    },array_slice($grid['rows'],0,100));
    $result = ['summary' => $summary,'rows' => $previewRows,'rowCount' => count($grid['rows']),'previewLimit' => 100,'issues' => array_slice($issues,0,100),'issueCount' => count($issues),'previewKey' => $scope,'dateRange' => $dates ? ['start' => $dates[0],'end' => end($dates)] : null,'fileName' => $name];
    if ($action === 'preview') {
        $_SESSION['feedback_preview'] = $scope;
        respond($result);
    }
    if (!$summary['newReviews']) {
        $connection->rollBack();
        respond(['message' => 'No new valid feedback remains to import. Existing records were preserved.'],422);
    }
    if (($_POST['confirm'] ?? '') !== 'yes') throw new RuntimeException('Confirm the import after reviewing its preview.');
    $connection->prepare("INSERT INTO import_batches (dataset_type,file_name,file_sha256,hub_id,status,imported_by) VALUES ('reviews',?,?,?,'validating',?)")->execute([$name,$scope,$hub,$user['id']]);
    $batchId = (int) $connection->lastInsertId();
    $insertRow = $connection->prepare('INSERT INTO import_rows (batch_id,sheet_name,source_reference,raw_payload,status) VALUES (?,?,?,?,?)');
    $insertReview = $connection->prepare('INSERT INTO customer_reviews (hub_id,review_date,customer_name,keywords,review_text,source_platform,review_fingerprint,import_row_id) VALUES (?,?,?,?,?,?,?,?)');
    $insertProduct = $connection->prepare('INSERT INTO review_products (review_id,product_id,assignment_method) VALUES (?,?,?)');
    $insertSentiment = $connection->prepare('INSERT INTO sentiment_results (review_id,sentiment,score,model_name,model_version,analyzed_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())');
    $insertDetails = $connection->prepare('INSERT INTO sentiment_details (result_id,needs_review,evidence_json) VALUES (?,1,?)');
    $insertIssue = $connection->prepare('INSERT INTO import_issues (import_row_id,issue_code,message) VALUES (?,?,?)');
    foreach ($grid['rows'] as $row) {
        $status = $row['status'] === 'accepted' ? 'accepted' : ($row['status'] === 'conflict' ? 'needs_review' : 'rejected');
        $insertRow->execute([$batchId,$row['sheet'],'row ' . $row['row'],json_encode($row,JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),$status]);
        $rowId = (int) $connection->lastInsertId();
        if ($row['issue']) $insertIssue->execute([$rowId,strtoupper('FEEDBACK_' . $row['status']),$row['issue']]);
        if ($row['status'] !== 'accepted') continue;
        $insertReview->execute([$hub,$row['date'],$row['name'] ?: null,$row['keywords'] ?: null,$row['post'],$platform,$row['fingerprint'],$rowId]);
        $reviewId = (int) $connection->lastInsertId();
        foreach ($row['products'] as $code) $insertProduct->execute([$reviewId,$products[$code],$row['assignment']]);
        $insertSentiment->execute([$reviewId,$row['analysis']['label'],$row['analysis']['score'],'English-Taglish lexicon',FEEDBACK_MODEL_VERSION]);
        $resultId = (int) $connection->lastInsertId();
        $insertDetails->execute([$resultId,json_encode($row['analysis'],JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
    }
    $connection->prepare("UPDATE import_batches SET status = 'needs_review',completed_at = UTC_TIMESTAMP() WHERE id = ?")->execute([$batchId]);
    $connection->commit();
    respond(array_merge($result,['batchId' => $batchId,'message' => 'Feedback imported. Automatic labels are provisional and can be confirmed or corrected by the owner.']));
} catch (Throwable $failure) {
    if (isset($connection) && $connection->inTransaction()) $connection->rollBack();
    if ($failure instanceof PDOException) {
        error_log('Feedback import: ' . $failure->getMessage());
        respond(['message' => 'Import database/feedback-update.sql first and check the PHP server log. No partial import was saved.'],500);
    }
    respond(['message' => $failure instanceof RuntimeException ? $failure->getMessage() : 'Feedback could not be read. No import was saved.'],422);
}
