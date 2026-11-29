<?php
require __DIR__ . '/session.php';
require __DIR__ . '/sales-file.php';
require __DIR__ . '/analytics.php';

try {
    $user = requireActiveUser();
    if ($user['role'] !== 'owner') {
        respond(['message' => 'Only the restaurant owner can import sales data.'], 403);
    }
    $clock = new DateTimeImmutable('now', new DateTimeZone('Asia/Manila'));
    $currentYear = (int) $clock->format('Y');
    $today = $clock->format('Y-m-d');
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        respond(['firstYear' => 2021, 'currentYear' => $currentYear, 'today' => $today, 'maxFileBytes' => 8 * 1024 * 1024]);
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: GET, POST');
        respond(['message' => 'Use GET or POST for imports.'], 405);
    }
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($csrf) || !hash_equals($_SESSION['csrf_token'], $csrf)) {
        respond(['message' => 'Session verification failed. Refresh and try again.'], 403);
    }
$action = $_POST['action'] ?? '';
$product = $_POST['product'] ?? '';
$selection = $_POST['year'] ?? '';

// Import mode: new sales or correction of existing sales.
$importType = $_POST['importType'] ?? 'new';

if (!in_array($importType, ['new', 'correction'], true)) {
    respond(['message' => 'Invalid sales import type.'], 422);
}
    if (!in_array($action, ['preview','commit'], true) || !in_array($product, ['ribeye','wagyu'], true) || !is_string($selection) || ($selection !== 'all' && (!preg_match('/^\d{4}$/D', $selection) || (int) $selection < 2021 || (int) $selection > $currentYear))) {
        respond(['message' => 'Select Ribeye or Wagyu and a year from 2021 through the current year.'], 422);
    }
    $upload = $_FILES['file'] ?? null;
    if (!$upload || ($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'])) {
        respond(['message' => 'Select a file and check PHP upload limits. The website accepts files up to 8 MB.'], 422);
    }
    if ($upload['size'] > 8 * 1024 * 1024 || $upload['size'] === 0) {
        respond(['message' => 'Choose a non-empty CSV or Excel file up to 8 MB.'], 413);
    }
    $fileName = basename($upload['name']);
    $extension = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
    if (!in_array($extension, ['csv','xlsx'], true)) {
        respond(['message' => 'Supported files: .csv and .xlsx. Save older .xls workbooks as .xlsx first.'], 422);
    }
    $connection = database();
    $hubId = $connection->query("SELECT id FROM hubs WHERE code = 'sucat'")->fetchColumn();
    $statement = $connection->prepare('SELECT id,quantity_unit FROM products WHERE code = ? AND is_active = 1');
    $statement->execute([$product]);
    $productRecord = $statement->fetch();
    if (!$hubId || !$productRecord || ($productRecord['quantity_unit'] !== null && $productRecord['quantity_unit'] !== 'kg')) {
        respond(['message' => 'Configure the Sucat hub and selected product with kg units before importing.'], 422);
    }

    // Load the selected product's price history once. Each daily sale is matched
    // to the latest price whose effective_from date is on or before sale_date.
    $priceStatement = $connection->prepare(
        'SELECT price_per_kg, effective_from FROM product_prices WHERE product_id = ? ORDER BY effective_from ASC'
    );
    $priceStatement->execute([$productRecord['id']]);
    $priceHistory = $priceStatement->fetchAll(PDO::FETCH_ASSOC);
    $priceForDate = static function (string $saleDate) use ($priceHistory): ?float {
        $applicablePrice = null;
        foreach ($priceHistory as $priceRecord) {
            if ($priceRecord['effective_from'] > $saleDate) {
                break;
            }
            $applicablePrice = (float) $priceRecord['price_per_kg'];
        }
        return $applicablePrice;
    };
    $grid = parseSalesGrid(
        readSalesFile($upload['tmp_name'], $extension, $product),
        $selection,
        $currentYear,
        $today,
        $priceHistory
    );
    if (!empty($grid['errors'])) {
        respond(['message' => 'The file does not match the required format.', 'errors' => array_slice($grid['errors'], 0, 50)], 422);
    }
    

    if (
    $importType === 'correction' &&
    $action === 'commit' &&
    ($_POST['acknowledgeCorrection'] ?? '') !== 'yes'
) {
    respond([
        'message' => 'Please review and confirm the proposed sales corrections.'
    ], 422);
}



    $fileSha = hash_file('sha256', $upload['tmp_name']);
    $scopeSha = hash(
    'sha256',
    $fileSha . "\0" . $product . "\0" . $selection
);

if ($importType === 'correction') {
    $scopeSha = hash('sha256', $scopeSha . "\0correction");
}
    if ($action === 'commit') {
        if (
    $importType === 'new' &&
    (
        !is_string($_POST['previewKey'] ?? null) ||
        !hash_equals($scopeSha, $_POST['previewKey'])
    )
) {
            respond(['message' => 'The file or selection changed. Preview it again before importing.'], 409);
        }
        $connection->beginTransaction();
if ($importType === 'new') {
    $statement = $connection->prepare("SELECT id,status FROM import_batches WHERE dataset_type = 'sales' AND file_sha256 = ? FOR UPDATE");

    $statement->execute([$scopeSha]);

    $prior = $statement->fetch();

    if ($prior) {
        $connection->rollBack();

        respond([
            'message' => 'This file and selection were already imported. No changes were made.',
            'alreadyImported' => true,
            'batchId' => (int) $prior['id']
        ]);
    }
}
    }
    $statement = $connection->prepare('SELECT sale_date,quantity,revenue FROM daily_sales WHERE hub_id = ? AND product_id = ? AND sale_date BETWEEN ? AND ?' . ($action === 'commit' ? ' FOR UPDATE' : ''));
    $statement->execute([$hubId, $productRecord['id'], '2021-01-01', $today]);
    $existing = [];
    foreach ($statement->fetchAll() as $record) {
        $existing[$record['sale_date']] = $record;
    }
    $summary = ['newRecords' => 0, 'existingMatches' => 0, 'conflicts' => 0, 'invalidDateCells' => 0, 'futureDateCells' => 0, 'paddingSkipped' => 0, 'futureBlankSkipped' => 0, 'newZeroSales' => 0, 'newQuantityKg' => 0, 'newRevenuePhp' => 0, 'excludedQuantityKg' => 0];
    $summary['correctionBlankSkipped'] = 0;
    $summary['updatedRecords'] = 0;
    $summary['quantityDifferenceKg'] = 0;
    $summary['revenueDifferencePhp'] = 0;

    $corrections = [];
    $yearTotals = [];
    $issues = [];
    foreach ($grid['rows'] as &$row) {
        $year = substr($row['sale_date'], 0, 4);
        if (!isset($yearTotals[$year])) {
            $yearTotals[$year] = ['year' => (int) $year, 'validRecords' => 0, 'quantityKg' => 0, 'revenuePhp' => 0];
        }
        $row['status'] = 'accepted';
        $row['issue_message'] = null;

        if (
            $importType === 'correction' &&
            $row['eligible'] &&
            !empty($row['was_blank'])
        ) {
            $row['status'] = 'rejected';
            $summary['correctionBlankSkipped']++;
            continue;
        }
        if (!$row['eligible']) {
            $row['status'] = $row['issue_code'] ? 'needs_review' : 'rejected';
            if ($row['issue_code'] === 'INVALID_SALE_DATE') {
                $summary['invalidDateCells']++;
                $row['issue_message'] = 'Invalid date ' . $row['sale_date'] . ': ' . $row['quantity_kg'] . ' kg will be excluded.';
            } elseif ($row['issue_code'] === 'FUTURE_SALE_DATE') {
                $summary['futureDateCells']++;
                $row['issue_message'] = 'Future date ' . $row['sale_date'] . ': actual sales cannot be imported yet.';
            } elseif ($row['sale_date'] > $today && checkdate((int) substr($row['sale_date'], 5, 2), (int) substr($row['sale_date'], 8, 2), (int) $year)) {
                $summary['futureBlankSkipped']++;
            } else {
                $summary['paddingSkipped']++;
            }
            if ($row['issue_code']) {
                $summary['excludedQuantityKg'] += $row['quantity_kg'];
            }
        } else {
            $unitPrice = $priceForDate($row['sale_date']);
            if ($unitPrice === null || $unitPrice <= 0) {
                respond([
                    'message' => 'No valid historical price is configured for ' . $product . ' on ' . $row['sale_date'] . '. Add a product price effective on or before this date, then preview the import again.'
                ], 422);
            }
            $row['unit_price_php'] = $unitPrice;
            $row['calculated_revenue_php'] = round($row['quantity_kg'] * $unitPrice, 2);
            $yearTotals[$year]['validRecords']++;
            $yearTotals[$year]['quantityKg'] += $row['quantity_kg'];
            $yearTotals[$year]['revenuePhp'] += $row['calculated_revenue_php'];
$prior = $existing[$row['sale_date']] ?? null;

$row['import_operation'] = 'insert';

if ($importType === 'correction' && $prior !== null) {

    $row['previous_quantity_kg'] = $prior['quantity'];
    $row['previous_revenue_php'] = $prior['revenue'];
    $row['corrected_by'] = (int) $user['id'];

    // Preserve records with matching quantities.
    if (
        $prior['quantity'] !== null &&
        abs((float) $prior['quantity'] - $row['quantity_kg']) < 0.0005
    ) {
        $row['status'] = 'rejected';
        $row['import_operation'] = 'unchanged';
        $summary['existingMatches']++;
        continue;
    }

    // Identify records requiring correction.
    $row['import_operation'] = 'update';

    $quantityDifference = round(
        $row['quantity_kg'] - (float) $prior['quantity'],
        3
    );

    $revenueDifference = round(
        $row['calculated_revenue_php'] - (float) $prior['revenue'],
        2
    );

    $summary['updatedRecords']++;
    $summary['quantityDifferenceKg'] += $quantityDifference;
    $summary['revenueDifferencePhp'] += $revenueDifference;

    $corrections[] = [
        'date' => $row['sale_date'],
        'previousQuantity' => $prior['quantity'],
        'correctedQuantity' => $row['quantity_kg'],
        'quantityDifference' => $quantityDifference,
        'previousRevenue' => $prior['revenue'],
        'correctedRevenue' => $row['calculated_revenue_php']
    ];

    continue;
}

if ($prior) {
                if ($prior['quantity'] !== null && $prior['revenue'] !== null && abs((float) $prior['quantity'] - $row['quantity_kg']) < 0.0005 && abs((float) $prior['revenue'] - $row['calculated_revenue_php']) < 0.005) {
                    $row['status'] = 'rejected';
                    $summary['existingMatches']++;
                } else {
                    $row['status'] = 'needs_review';
                    $row['issue_code'] = 'EXISTING_DAILY_SALE';
                    $row['issue_message'] = 'A different saved quantity or revenue exists on ' . $row['sale_date'] . '. It will be preserved.';
                    $summary['conflicts']++;
                }
            } else {
                $summary['newRecords']++;
                $summary['newQuantityKg'] += $row['quantity_kg'];
                $summary['newRevenuePhp'] += $row['calculated_revenue_php'];
                $summary['newZeroSales'] += (int) ($row['quantity_kg'] === 0.0 || $row['quantity_kg'] === 0);
            }
        }
        if ($row['issue_code']) {
            $issues[] = ['code' => $row['issue_code'], 'sheet' => $row['sheet_name'], 'cell' => $row['source_reference'], 'message' => $row['issue_message']];
        }
    }
    unset($row);

    $previewKey = $scopeSha;

if ($importType === 'correction') {
    ksort($existing);

    $previewKey = hash(
        'sha256',
        json_encode([
            'scope' => $scopeSha,
            'hubId' => $hubId,
            'productId' => $productRecord['id'],
            'existingSales' => $existing,
            'proposedRows' => $grid['rows']
        ], JSON_THROW_ON_ERROR)
    );

    if (
        $action === 'commit' &&
        (
            !is_string($_POST['previewKey'] ?? null) ||
            !hash_equals($previewKey, $_POST['previewKey'])
        )
    ) {
        if ($connection->inTransaction()) {
            $connection->rollBack();
        }

        respond([
            'message' => 'Sales records changed after the preview. Please preview the correction again.'
        ], 409);
    }
}
    ksort($yearTotals);
    $summary['newQuantityKg'] = round($summary['newQuantityKg'], 3);
    $summary['newRevenuePhp'] = round($summary['newRevenuePhp'], 2);
    $summary['excludedQuantityKg'] = round($summary['excludedQuantityKg'], 3);
    $monthlyChecks = $grid['monthly_checks'] ?? [];

    $monthlyMismatches = array_values(array_filter(
        $monthlyChecks,
        function ($check) {
            return $check['volume_matches'] === false
                || $check['value_matches'] === false;
        }
    ));

    $result = [
        'product' => $product,
        'detectedYears' => $grid['detected_years'],
        'selectedYears' => array_map('intval', array_keys($yearTotals)),
        'yearTotals' => array_values($yearTotals),
        'summary' => $summary,
        'importType' => $importType,
        'corrections' => $corrections,
        'issues' => array_slice($issues, 0, 50),
        'issueCount' => count($issues),
        'monthlyChecks' => $monthlyChecks,
        'monthlyMismatches' => $monthlyMismatches,
        'monthlyMismatchCount' => count($monthlyMismatches),
        'previewKey' => $previewKey,
        'fileName' => $fileName
    ];

    if ($action === 'preview') {
    respond($result);
}

    if (
    $importType === 'correction' &&
    $summary['updatedRecords'] === 0 &&
    $summary['newRecords'] === 0
) {
    if ($connection->inTransaction()) {
        $connection->rollBack();
    }

    respond(array_merge($result, [
        'noChanges' => true,
        'message' => 'No sales corrections are necessary. Existing records were preserved.'
    ]));
}

    if (
        !empty($issues)
        && ($_POST['acknowledgeIssues'] ?? '') !== 'yes'
    ) {
        if ($connection->inTransaction()) {
            $connection->rollBack();
        }

        respond([
            'message' => 'Please acknowledge the flagged daily sales cells before importing.'
        ], 422);
    }

    if (
        !empty($monthlyMismatches)
        && ($_POST['acknowledgeMonthly'] ?? '') !== 'yes'
    ) {
        if ($connection->inTransaction()) {
            $connection->rollBack();
        }

        respond([
            'message' => 'Please acknowledge the monthly total mismatches before importing.'
        ], 422);
    }
    // Never allow sales records to be written outside an active transaction.
if ($action !== 'commit' || !$connection->inTransaction()) {
    throw new RuntimeException(
        'No active import transaction. Please preview the file again.'
    );
}
    $batchSha = $scopeSha;

if ($importType === 'correction') {
    $batchSha = hash(
        'sha256',
        $scopeSha . "\0" . bin2hex(random_bytes(16))
    );
}

$connection->prepare("INSERT INTO import_batches (dataset_type,file_name,file_sha256,hub_id,status,imported_by) VALUES ('sales',?,?,?,'validating',?)")->execute([$fileName, $batchSha, $hubId, $user['id']]);
    $batchId = $connection->lastInsertId();
    $insertRow = $connection->prepare('INSERT INTO import_rows (batch_id,sheet_name,source_reference,raw_payload,status) VALUES (?,?,?,?,?)');
    $insertIssue = $connection->prepare('INSERT INTO import_issues (import_row_id,issue_code,message) VALUES (?,?,?)');
    $insertSale = $connection->prepare("INSERT INTO daily_sales (hub_id,product_id,sale_date,quantity,revenue,revenue_basis,data_status,import_row_id) VALUES (?,?,?,?,?,'recorded','observed',?)");
    $updateSale = $connection->prepare("
    UPDATE daily_sales
    SET quantity = ?,
        revenue = ?,
        revenue_basis = 'recorded',
        data_status = 'observed',
        import_row_id = ?
    WHERE hub_id = ?
      AND product_id = ?
      AND sale_date = ?
");
    if (steakAnalyticsReady($connection)) {
        $acceptedDates = array_column(array_filter($grid['rows'], function ($row) { return $row['status'] === 'accepted'; }), 'sale_date');
        ensureSteakDates($connection, $acceptedDates);
    }
    foreach ($grid['rows'] as $row) {
        $row['source_file_sha256'] = $fileSha;
        $row['import_type'] = $importType;
        $row['product_code'] = $product;
        $row['quantity_unit'] = 'kg';
        $insertRow->execute([$batchId, $row['sheet_name'], $row['source_reference'], json_encode($row, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $row['status']]);
        $rowId = $connection->lastInsertId();
        if ($row['issue_code']) {
            $insertIssue->execute([$rowId, $row['issue_code'], $row['issue_message']]);
        }
        if ($row['status'] === 'accepted') {
    if (
        $importType === 'correction' &&
        ($row['import_operation'] ?? '') === 'update'
    ) {
        $updateSale->execute([
            $row['quantity_kg'],
            $row['calculated_revenue_php'],
            $rowId,
            $hubId,
            $productRecord['id'],
            $row['sale_date']
        ]);

        if ($updateSale->rowCount() !== 1) {
            throw new RuntimeException(
                'Unable to correct the saved sale on ' .
                $row['sale_date'] .
                '. No changes were saved.'
            );
        }
    } else {
        $insertSale->execute([
            $hubId,
            $productRecord['id'],
            $row['sale_date'],
            $row['quantity_kg'],
            $row['calculated_revenue_php'],
            $rowId
        ]);
    }
        }
    }
    $connection->prepare("UPDATE products SET quantity_unit = 'kg' WHERE id = ? AND quantity_unit IS NULL")->execute([$productRecord['id']]);
    $status = (empty($issues) && empty($monthlyMismatches)) ? 'completed' : 'needs_review';
    $connection->prepare('UPDATE import_batches SET status = ?,completed_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$status, $batchId]);
    $connection->commit();
    respond(array_merge($result, ['batchId' => (int) $batchId, 'status' => $status, 'message' => $importType === 'correction'
    ? 'Sales correction completed. Matching records were preserved.'
    : 'Import completed. Existing sales were preserved.']));
} catch (PDOException $failure) {
    if (isset($connection) && $connection->inTransaction()) {
        $connection->rollBack();
    }
    error_log('South Steak sales import: ' . $failure->getMessage());
    respond(['message' => 'The database could not complete the import. No partial import was saved. Check the server log and preview again.'], 500);
} catch (Throwable $failure) {
    if (isset($connection) && $connection->inTransaction()) {
        $connection->rollBack();
    }
    respond(['message' => $failure instanceof RuntimeException ? $failure->getMessage() : 'The file could not be read. No import was saved.'], 422);
}
