<?php
require __DIR__ . '/session.php';
require __DIR__ . '/feedback-model.php';

try {
    $user = requireActiveUser();
    $connection = database();
    $connection->query('SELECT result_id FROM sentiment_details LIMIT 0');
    $hub = (int) $connection->query("SELECT id FROM hubs WHERE code = 'sucat' AND is_active = 1")->fetchColumn();
    if (!$hub) throw new RuntimeException('The Sucat hub is not configured.');
    $today = (new DateTimeImmutable('now',new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    $products = $connection->query("SELECT id,code,name FROM products WHERE is_active = 1 AND code IN ('ribeye','wagyu') ORDER BY id")->fetchAll();
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $start = $_GET['start'] ?? '';
        $end = $_GET['end'] ?? '';
        $product = $_GET['product'] ?? 'all';
        $label = $_GET['sentiment'] ?? 'all';
        $pending = $_GET['pending'] ?? '0';
        $page = $_GET['page'] ?? '1';
        $search = $_GET['search'] ?? '';
        foreach ([$start,$end,$product,$label,$pending,$page,$search] as $value) if (!is_string($value)) throw new RuntimeException('Invalid report filter.');
        if (!in_array($product,['all','ribeye','wagyu','general'],true) || !in_array($label,['all','positive','neutral','negative'],true) || !in_array($pending,['0','1'],true) || !ctype_digit($page) || (int) $page < 1 || strlen($search) > 200) throw new RuntimeException('Choose valid report filters.');
        if (($start === '') !== ($end === '')) throw new RuntimeException('Choose both dates or clear the date range.');
        if ($start !== '') {
            feedbackDate($start,false,false,$today);
            feedbackDate($end,false,false,$today);
            if ($start > $end) throw new RuntimeException('End date must follow start date.');
        }
        $where = ['r.hub_id = ?'];
        $args = [$hub];
        if ($start !== '') { $where[] = 'r.review_date BETWEEN ? AND ?'; $args[] = $start; $args[] = $end; }
        if ($product === 'general') $where[] = 'NOT EXISTS (SELECT 1 FROM review_products rp WHERE rp.review_id = r.id)';
        elseif ($product !== 'all') {
            $where[] = 'EXISTS (SELECT 1 FROM review_products rp INNER JOIN products p ON p.id = rp.product_id WHERE rp.review_id = r.id AND p.code = ?)';
            $args[] = $product;
        }
        if ($pending === '1') $where[] = 'COALESCE(d.needs_review,1) = 1';
        if (trim($search) !== '') {
            $where[] = "LOCATE(?,CONCAT_WS(' ',r.customer_name,r.review_text,r.keywords)) > 0";
            $args[] = trim($search);
        }
        $join = ' FROM customer_reviews r
    LEFT JOIN (
        SELECT review_id, MAX(id) AS latest_id
        FROM sentiment_results
        GROUP BY review_id
    ) latest ON latest.review_id = r.id
    LEFT JOIN sentiment_results s ON s.id = latest.latest_id
    LEFT JOIN sentiment_details d ON d.result_id = s.id
    WHERE ' . implode(' AND ', $where);
        $connection->beginTransaction();

        // DEFENSE: SENTIMENT CATEGORY FREQUENCY
// Counts total customer feedback records.
// Separately counts positive, neutral, and negative labels.
// Also tracks unanalyzed and pending-review feedback.
// These counts provide descriptive sentiment summaries.
// The query retrieves saved classification results.
        $statement = $connection->prepare("SELECT COUNT(*) total,COALESCE(SUM(s.sentiment = 'positive'),0) positive,COALESCE(SUM(s.sentiment = 'neutral'),0) neutral,COALESCE(SUM(s.sentiment = 'negative'),0) negative,COALESCE(SUM(s.id IS NULL),0) unanalyzed,COALESCE(SUM(COALESCE(d.needs_review,1) = 1),0) pending" . $join);
        $statement->execute($args);
        $summary = array_map('intval',$statement->fetch());
        // Historical sentiment distribution by year and month.
        $statement = $connection->prepare(
            "SELECT
                YEAR(r.review_date) AS review_year,
                MONTH(r.review_date) AS review_month,
                COUNT(*) AS total,
                COALESCE(SUM(s.sentiment = 'positive'), 0) AS positive,
                COALESCE(SUM(s.sentiment = 'neutral'), 0) AS neutral,
                COALESCE(SUM(s.sentiment = 'negative'), 0) AS negative,
                COALESCE(SUM(s.id IS NULL), 0) AS unanalyzed"
            . $join .
            " GROUP BY YEAR(r.review_date), MONTH(r.review_date)
            ORDER BY review_year ASC, review_month ASC"
        );

        $statement->execute($args);

        $monthlySentiment = [];
        $yearlySentiment = [];

        foreach ($statement->fetchAll() as $period) {
            $year = (int) $period['review_year'];
            $month = (int) $period['review_month'];

            $record = [
                'year' => $year,
                'month' => $month,
                'total' => (int) $period['total'],
                'positive' => (int) $period['positive'],
                'neutral' => (int) $period['neutral'],
                'negative' => (int) $period['negative'],
                'unanalyzed' => (int) $period['unanalyzed']
            ];

            $monthlySentiment[] = $record;

            if (!isset($yearlySentiment[$year])) {
                $yearlySentiment[$year] = [
                    'year' => $year,
                    'total' => 0,
                    'positive' => 0,
                    'neutral' => 0,
                    'negative' => 0,
                    'unanalyzed' => 0
                ];
            }

            foreach ([
                'total',
                'positive',
                'neutral',
                'negative',
                'unanalyzed'
            ] as $field) {
                $yearlySentiment[$year][$field] += $record[$field];
            }
        }

        $historicalSentiment = [
            'yearly' => array_values($yearlySentiment),
            'monthly' => $monthlySentiment
        ];
        $rowJoin = $join;
        $rowArgs = $args;
        if ($label !== 'all') { $rowJoin .= ' AND s.sentiment = ?'; $rowArgs[] = $label; }
        $statement = $connection->prepare('SELECT COUNT(*)' . $rowJoin);
        $statement->execute($rowArgs);
        $totalRows = (int) $statement->fetchColumn();



// Word clouds grouped by sentiment classification.
$wordCloudStatement = $connection->prepare(
    'SELECT r.review_text, s.sentiment' . $join .
    ' ORDER BY r.review_date DESC, r.id DESC'
);

$wordCloudStatement->execute($args);

// Separate customer reviews by sentiment.
$groupedReviews = [
    'positive' => [],
    'neutral' => [],
    'negative' => []
];

foreach ($wordCloudStatement->fetchAll(PDO::FETCH_ASSOC) as $review) {

    $sentiment = $review['sentiment'];

    if (isset($groupedReviews[$sentiment])) {

        $groupedReviews[$sentiment][] =
            $review['review_text'];
    }
}

// Compute word frequencies independently for each sentiment.
$wordClouds = [];

foreach ($groupedReviews as $sentiment => $reviews) {

    $wordClouds[$sentiment] = feedbackWordCloud(
        $reviews,
        50
    );
}



        $pages = max(1,(int) ceil($totalRows / 20));
        $page = min((int) $page,$pages);
        $statement = $connection->prepare('SELECT r.id,r.review_date,r.customer_name,r.keywords,r.review_text,r.source_platform,s.id result_id,s.sentiment,s.score,s.model_name,s.model_version,COALESCE(d.needs_review,1) needs_review,d.evidence_json,d.review_note' . $rowJoin . ' ORDER BY r.review_date DESC,r.id DESC LIMIT 20 OFFSET ' . (($page - 1) * 20));
        $statement->execute($rowArgs);
        $rows = [];
        foreach ($statement->fetchAll() as $row) {
            $statementProducts = $connection->prepare('SELECT p.code FROM review_products rp INNER JOIN products p ON p.id = rp.product_id WHERE rp.review_id = ? ORDER BY p.code');
            $statementProducts->execute([$row['id']]);
            $evidence = json_decode($row['evidence_json'] ?? '{}',true) ?: [];
            $rows[] = ['id' => (int) $row['id'],'date' => $row['review_date'],'name' => $row['customer_name'] ?? '', 'keywords' => $row['keywords'] ?? '', 'post' => $row['review_text'],'platform' => $row['source_platform'],'products' => $statementProducts->fetchAll(PDO::FETCH_COLUMN),'resultId' => $row['result_id'] === null ? null : (int) $row['result_id'],'sentiment' => $row['sentiment'],'score' => $row['score'] === null ? null : (float) $row['score'],'model' => $row['model_name'],'version' => $row['model_version'],'needsReview' => (bool) $row['needs_review'],'reason' => $evidence['reason'] ?? 'Review label and product assignment.','evidence' => $evidence['evidence'] ?? [],'reviewNote' => $row['review_note']];
        }
        $statement = $connection->prepare('SELECT MIN(review_date) start,MAX(review_date) end FROM customer_reviews WHERE hub_id = ?');
        $statement->execute([$hub]);
        $available = $statement->fetch();
        $connection->commit();
        respond([
            'today' => $today,
            'canEdit' => $user['role'] === 'owner',
            'products' => array_map(function ($p) {
                return [
                    'id' => $p['code'],
                    'label' => $p['name']
                ];
            }, $products),
            'summary' => $summary,
            'historicalSentiment' => $historicalSentiment,
            'wordClouds' => $wordClouds,
            'availableRange' => $available,
            'rows' => $rows,
            'page' => $page,
            'pages' => $pages,
            'totalRows' => $totalRows
        ]);
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') { header('Allow: GET, POST'); respond(['message' => 'Use GET or POST.'],405); }
    if ($user['role'] !== 'owner') respond(['message' => 'Only the owner can confirm or correct feedback results.'],403);
    if (!is_string($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null) || !hash_equals($_SESSION['csrf_token'],$_SERVER['HTTP_X_CSRF_TOKEN'])) respond(['message' => 'Session verification failed.'],403);
    $input = json_decode(file_get_contents('php://input'),true);
    if (!is_array($input) || !is_int($input['reviewId'] ?? null) || !in_array($input['sentiment'] ?? '',['positive','neutral','negative'],true) || !is_array($input['products'] ?? null)) throw new RuntimeException('Select a valid review, sentiment and product assignment.');
    $codes = array_values(array_unique($input['products']));
    sort($codes);
    foreach ($codes as $code) if (!in_array($code,['ribeye','wagyu'],true)) throw new RuntimeException('Choose Ribeye, Wagyu, both, or General.');
    $note = $input['note'] ?? '';
    $key = $input['requestId'] ?? '';
    if (!is_string($note) || trim($note) === '' || strlen($note) > 2000 || !is_string($key) || !preg_match('/^[a-zA-Z0-9-]{16,40}$/D',$key)) throw new RuntimeException('Enter a review note and retry from a refreshed form.');
    $requestKey = 'owner:' . $user['id'] . ':' . $key;
    $payloadHash = hash('sha256',json_encode([$input['reviewId'],$input['sentiment'],$codes,trim($note)],JSON_THROW_ON_ERROR));
    $connection->beginTransaction();
    $lock = $connection->prepare('SELECT id FROM customer_reviews WHERE id = ? AND hub_id = ? FOR UPDATE');
    $lock->execute([$input['reviewId'],$hub]);
    if (!$lock->fetchColumn()) throw new RuntimeException('Feedback was not found.');
    $statement = $connection->prepare('SELECT evidence_json FROM sentiment_details WHERE request_key = ?');
    $statement->execute([$requestKey]);
    $prior = $statement->fetchColumn();
    if ($prior) {
        $saved = json_decode($prior,true);
        if (($saved['payloadHash'] ?? '') !== $payloadHash) { $connection->rollBack(); respond(['message' => 'This request was used for a different correction. Refresh and check the saved review before trying again.'],409); }
        $connection->commit();
        respond(['message' => 'This review correction was already saved.']);
    }
    $statement = $connection->prepare('SELECT MAX(id) FROM sentiment_results WHERE review_id = ?');
    $statement->execute([$input['reviewId']]);
    $latest = $statement->fetchColumn();
    $latest = $latest === null ? null : (int) $latest;
    if (($input['baseResultId'] ?? null) !== $latest) { $connection->rollBack(); respond(['message' => 'The feedback result changed. Refresh and review the latest label.'],409); }
    $statement = $connection->prepare('SELECT p.code FROM review_products rp INNER JOIN products p ON p.id = rp.product_id WHERE rp.review_id = ? ORDER BY p.code');
    $statement->execute([$input['reviewId']]);
    $oldProducts = $statement->fetchAll(PDO::FETCH_COLUMN);
    $productIds = [];
    foreach ($products as $product) $productIds[$product['code']] = (int) $product['id'];
    foreach ($codes as $code) if (!isset($productIds[$code])) throw new RuntimeException('Selected product is not active.');
    $statement = $connection->prepare("INSERT INTO sentiment_results (review_id,sentiment,score,model_name,model_version,analyzed_at) VALUES (?,?,NULL,'Owner review','manual-v1',UTC_TIMESTAMP())");
    $statement->execute([$input['reviewId'],$input['sentiment']]);
    $resultId = (int) $connection->lastInsertId();
    $evidence = ['reason' => 'Confirmed or corrected by owner.','previousResultId' => $latest,'previousProducts' => $oldProducts,'products' => $codes,'payloadHash' => $payloadHash];
    $connection->prepare('INSERT INTO sentiment_details (result_id,needs_review,evidence_json,reviewed_by,review_note,request_key) VALUES (?,0,?,?,?,?)')->execute([$resultId,json_encode($evidence,JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),$user['id'],trim($note),$requestKey]);
    $connection->prepare('DELETE FROM review_products WHERE review_id = ?')->execute([$input['reviewId']]);
    foreach ($codes as $code) $connection->prepare("INSERT INTO review_products (review_id,product_id,assignment_method) VALUES (?,?,'manual')")->execute([$input['reviewId'],$productIds[$code]]);
    $connection->commit();
    respond(['message' => 'Feedback label and product assignment saved. The previous sentiment result remains in the audit history.']);
} catch (Throwable $failure) {
    if (isset($connection) && $connection->inTransaction()) $connection->rollBack();
    if ($failure instanceof PDOException) { error_log('Feedback report: ' . $failure->getMessage()); respond(['message' => 'Feedback could not be loaded or saved. Import database/feedback-update.sql and check the server log.'],500); }
    respond(['message' => $failure instanceof RuntimeException ? $failure->getMessage() : 'Feedback request could not be completed.'],422);
}
