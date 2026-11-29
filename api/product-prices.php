
<?php

require __DIR__ . '/session.php';

try {
    $user = requireActiveUser();

    if ($user['role'] !== 'owner') {
        respond(['message' => 'Only the restaurant owner can manage product prices.'], 403);
    }

    $connection = database();

    // GET: Retrieve price history for both products.
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $statement = $connection->query(
            "SELECT
                p.code AS product,
                p.name AS product_name,
                pp.price_per_kg,
                pp.effective_from
             FROM product_prices pp
             INNER JOIN products p ON p.id = pp.product_id
             WHERE p.code IN ('ribeye', 'wagyu')
             ORDER BY p.code, pp.effective_from DESC"
        );

        respond(['prices' => $statement->fetchAll(PDO::FETCH_ASSOC)]);
    }

    // POST: Save a new product price.
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: GET, POST');
        respond(['message' => 'Use GET or POST.'], 405);
    }

    // Verify CSRF token.
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';

    if (
        !is_string($csrf) ||
        !isset($_SESSION['csrf_token']) ||
        !hash_equals($_SESSION['csrf_token'], $csrf)
    ) {
        respond(['message' => 'Session verification failed. Refresh and try again.'], 403);
    }

    $product = $_POST['product'] ?? '';
    $price = $_POST['price'] ?? '';
    $effectiveDate = $_POST['effectiveDate'] ?? '';

    // Validate product.
    if (!in_array($product, ['ribeye', 'wagyu'], true)) {
        respond(['message' => 'Select a valid product.'], 422);
    }

    // Validate price.
    if (
        !is_string($price) ||
        !is_numeric($price) ||
        !is_finite((float) $price) ||
        (float) $price <= 0
    ) {
        respond(['message' => 'Enter a valid price greater than zero.'], 422);
    }

    // Validate effective date.
    if (
        !is_string($effectiveDate) ||
        !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $effectiveDate)
    ) {
        respond(['message' => 'Enter a valid effective date.'], 422);
    }

    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $effectiveDate);

    if (!$date || $date->format('Y-m-d') !== $effectiveDate) {
        respond(['message' => 'The effective date is invalid.'], 422);
    }

    // Find the selected product.
    $statement = $connection->prepare(
        'SELECT id FROM products WHERE code = ? AND is_active = 1'
    );

    $statement->execute([$product]);
    $productId = $statement->fetchColumn();

    if (!$productId) {
        respond(['message' => 'The selected product was not found.'], 404);
    }

    // Save the new price without changing historical prices.
    $statement = $connection->prepare(
        'INSERT INTO product_prices
            (product_id, price_per_kg, effective_from)
         VALUES (?, ?, ?)'
    );

    $statement->execute([
        $productId,
        number_format((float) $price, 2, '.', ''),
        $effectiveDate
    ]);

    respond([
        'message' => 'Product price saved successfully.',
        'price' => [
            'product' => $product,
            'price_per_kg' => (float) $price,
            'effective_from' => $effectiveDate
        ]
    ]);

} catch (PDOException $failure) {
    error_log('South Steak product prices: ' . $failure->getMessage());

    if ($failure->getCode() === '23000') {
        respond([
            'message' => 'A price already exists for this product on that effective date. Choose another date.'
        ], 409);
    }

    respond(['message' => 'The database could not save the product price.'], 500);

} catch (Throwable $failure) {
    error_log('South Steak product prices: ' . $failure->getMessage());

    respond(['message' => 'An unexpected error occurred.'], 500);
}
