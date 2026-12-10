
<?php

require __DIR__ . '/session.php';
require __DIR__ . '/analytics.php';

try {
    // Only authorized owners can record sales.
    $user = requireActiveUser();

    if ($user['role'] !== 'owner') {
        respond([
            'message' => 'Only the owner can record sales.'
        ], 403);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: POST');

        respond([
            'message' => 'Use POST for manual sales.'
        ], 405);
    }

    // Verify the existing session CSRF token.
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';

    if (
        !is_string($csrf) ||
        !hash_equals($_SESSION['csrf_token'], $csrf)
    ) {
        respond([
            'message' => 'Session verification failed.'
        ], 403);
    }

    $input = json_decode(
        file_get_contents('php://input'),
        true
    );

    if (!is_array($input)) {
        respond([
            'message' => 'Invalid sales request.'
        ], 422);
    }

    $action = $input['action'] ?? '';
    $saleDate = $input['date'] ?? '';
    $entries = $input['entries'] ?? [];

    if (!in_array($action, ['preview', 'commit'], true)) {
        respond([
            'message' => 'Invalid sales action.'
        ], 422);
    }

    // Validate the selected sales date.
    $today = (new DateTimeImmutable(
        'now',
        new DateTimeZone('Asia/Manila')
    ))->format('Y-m-d');

    $parsedDate = is_string($saleDate)
        ? DateTimeImmutable::createFromFormat(
            '!Y-m-d',
            $saleDate
        )
        : false;

    if (
        !$parsedDate ||
        $parsedDate->format('Y-m-d') !== $saleDate ||
        $saleDate < '2021-01-01' ||
        $saleDate > $today
    ) {
        respond([
            'message' => 'Select a valid sales date.'
        ], 422);
    }

    // Validate the number of product entries.
    if (
        !is_array($entries) ||
        count($entries) < 1 ||
        count($entries) > 2
    ) {
        respond([
            'message' => 'Enter sales for at least one product.'
        ], 422);
    }

    $quantities = [];

    foreach ($entries as $entry) {
        $product = $entry['product'] ?? '';
        $quantity = $entry['quantityKg'] ?? null;

        // Restrict the allowed products.
        if (!in_array(
            $product,
            ['ribeye', 'wagyu'],
            true
        )) {
            respond([
                'message' => 'Invalid product.'
            ], 422);
        }

        // One pack equals one kilogram.
        // Manual sales must be whole numbers.
        if (
            !is_int($quantity) ||
            $quantity < 0 ||
            $quantity > 99999999999
        ) {
            respond([
                'message' => 'Enter whole nonnegative quantities.'
            ], 422);
        }

        if (array_key_exists($product, $quantities)) {
            respond([
                'message' => 'Duplicate product in submission.'
            ], 422);
        }

        $quantities[$product] = $quantity;
    }

    ksort($quantities);

    $connection = database();

    if ($action === 'commit') {
        $connection->beginTransaction();
    }

    // Locate the Sucat hub.
    $hubId = $connection->query(
        "SELECT id FROM hubs
         WHERE code = 'sucat'
         AND is_active = 1"
    )->fetchColumn();

    if (!$hubId) {
        throw new RuntimeException(
            'The Sucat hub is unavailable.'
        );
    }

    $productQuery = $connection->prepare(
        "SELECT id, name, quantity_unit
         FROM products
         WHERE code = ?
         AND is_active = 1"
    );

    // Retrieve the price effective on the sale date.
    $priceQuery = $connection->prepare(
        "SELECT
            price_per_kg,
            effective_from,
            CAST(? AS DECIMAL(14,3)) * price_per_kg
                AS calculated_revenue
         FROM product_prices
         WHERE product_id = ?
         AND effective_from <= ?
         ORDER BY effective_from DESC
         LIMIT 1"
    );

    // Check for existing daily sales records.
    $existingQuery = $connection->prepare(
        "SELECT id, quantity, revenue
         FROM daily_sales
         WHERE hub_id = ?
         AND product_id = ?
         AND sale_date = ?"
    );

    $rows = [];
    $totalQuantity = 0;
    $totalRevenue = 0;
    $conflicts = 0;

    foreach ($quantities as $code => $quantity) {
        $productQuery->execute([$code]);
        $product = $productQuery->fetch();

        if (
            !$product ||
            $product['quantity_unit'] !== 'kg'
        ) {
            throw new RuntimeException(
                'Product must use kilograms.'
            );
        }

        $priceQuery->execute([
            $quantity,
            $product['id'],
            $saleDate
        ]);

        $price = $priceQuery->fetch();

        if (!$price || (float) $price['price_per_kg'] <= 0) {
            throw new RuntimeException(
                'No valid selling price is available for '
                . $product['name']
                . ' on the selected date.'
            );
        }

        $revenue = (float) $price['calculated_revenue'];

        // Respect the database revenue column's range.
        if ($revenue > 99999999999999.99) {
            throw new RuntimeException(
                'Calculated revenue exceeds the allowed range.'
            );
        }

        $existingQuery->execute([
            $hubId,
            $product['id'],
            $saleDate
        ]);

        $existing = $existingQuery->fetch();

        if ($existing) {
            $conflicts++;
        }

        $rows[] = [
            'product' => $code,
            'productId' => (int) $product['id'],
            'label' => $product['name'],
            'quantityKg' => $quantity,
            'pricePerKg' => (string) $price['price_per_kg'],
            'priceEffectiveDate' => $price['effective_from'],
            'revenuePhp' => $price['calculated_revenue'],
            'status' => $existing ? 'conflict' : 'new',
            'existingQuantity' => $existing
                ? $existing['quantity']
                : null,
            'existingRevenue' => $existing
                ? $existing['revenue']
                : null
        ];

        $totalQuantity += $quantity;
        $totalRevenue += $revenue;
    }

    // Bind the preview to the reviewed prices and quantities.
    $previewKey = hash_hmac(
        'sha256',
        json_encode([
            $user['id'],
            $hubId,
            $saleDate,
            $rows
        ], JSON_THROW_ON_ERROR),
        $_SESSION['csrf_token']
    );

    $result = [
        'date' => $saleDate,
        'entries' => $rows,
        'totalQuantityKg' => $totalQuantity,
        'totalRevenuePhp' => round($totalRevenue, 2),
        'conflicts' => $conflicts,
        'canSave' => $conflicts === 0,
        'previewKey' => $previewKey
    ];

    // Preview does not modify the database.
    if ($action === 'preview') {
        respond($result);
    }

    // Revalidate the preview before committing.
    $submittedKey = $input['previewKey'] ?? '';

    if (
        !is_string($submittedKey) ||
        !hash_equals($previewKey, $submittedKey) ||
        ($input['confirmed'] ?? false) !== true
    ) {
        throw new RuntimeException(
            'Sales or prices may have changed. '
            . 'Please preview and confirm the entry again.'
        );
    }

    if ($conflicts > 0) {
        throw new RuntimeException(
            'Sales already exist for the selected date. '
            . 'No existing records were overwritten.'
        );
    }

    // Ensure the date dimension contains the sales date.
    ensureSteakDates($connection, [$saleDate]);

    // Record the submission in the existing audit tables.
    $batchHash = hash(
        'sha256',
        'manual-sales-' . bin2hex(random_bytes(32))
    );

    $batch = $connection->prepare(
        "INSERT INTO import_batches
         (
            dataset_type,
            file_name,
            file_sha256,
            hub_id,
            status,
            imported_by
         )
         VALUES (
            'sales', ?, ?, ?, 'validating', ?
         )"
    );

    $batch->execute([
        'Manual sales - ' . $saleDate,
        $batchHash,
        $hubId,
        $user['id']
    ]);

    $batchId = $connection->lastInsertId();

    $insertRow = $connection->prepare(
        "INSERT INTO import_rows
         (
            batch_id,
            sheet_name,
            source_reference,
            raw_payload,
            status
         )
         VALUES (?, ?, ?, ?, 'accepted')"
    );

    $insertSale = $connection->prepare(
        "INSERT INTO daily_sales
         (
            hub_id,
            product_id,
            sale_date,
            quantity,
            revenue,
            revenue_basis,
            data_status,
            import_row_id
         )
         VALUES (
            ?, ?, ?, ?, ?, 'estimated', 'observed', ?
         )"
    );

    foreach ($rows as $row) {
        // Maintain the origin of each manual record.
        $payload = array_merge($row, [
            'source' => 'manual_recording',
            'sale_date' => $saleDate,
            'quantity_unit' => 'kg',
            'recorded_by' => $user['id']
        ]);

        $insertRow->execute([
            $batchId,
            'Manual Recording',
            $saleDate . '-' . $row['product'],
            json_encode(
                $payload,
                JSON_UNESCAPED_UNICODE |
                JSON_THROW_ON_ERROR
            )
        ]);

        $rowId = $connection->lastInsertId();

        // Save directly to the existing daily sales table.
        // The unique key prevents duplicate daily records.
        $insertSale->execute([
            $hubId,
            $row['productId'],
            $saleDate,
            $row['quantityKg'],
            $row['revenuePhp'],
            $rowId
        ]);
    }

    $connection->prepare(
        "UPDATE import_batches
         SET status = 'completed',
             completed_at = UTC_TIMESTAMP()
         WHERE id = ?"
    )->execute([$batchId]);

    // Save all entries together.
    $connection->commit();

    respond(array_merge($result, [
        'message' => 'Daily sales recorded successfully.',
        'savedRecords' => count($rows),
        'batchId' => (int) $batchId
    ]));

} catch (PDOException $failure) {
    if (
        isset($connection) &&
        $connection->inTransaction()
    ) {
        $connection->rollBack();
    }

    error_log(
        'South Steak manual sales: '
        . $failure->getMessage()
    );

    if ((int) ($failure->errorInfo[1] ?? 0) === 1062) {
        respond([
            'message' => 'A sales record already exists. '
                . 'No duplicate or partial entry was saved.'
        ], 409);
    }

    respond([
        'message' => 'Unable to save sales. '
            . 'Please check the database and try again.'
    ], 500);

} catch (Throwable $failure) {
    if (
        isset($connection) &&
        $connection->inTransaction()
    ) {
        $connection->rollBack();
    }

    error_log(
        'South Steak manual sales: '
        . $failure->getMessage()
    );

    respond([
        'message' => $failure instanceof RuntimeException
            ? $failure->getMessage()
            : 'Unable to process the sales entry.'
    ], 422);
}
