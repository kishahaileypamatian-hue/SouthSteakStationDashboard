<?php
require __DIR__ . '/session.php';

try {
    $user = requireActiveUser();
    $connection = database();

    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'POST') {
        if ($user['role'] !== 'owner') {
            respond([
                'message' => 'Only the owner can edit product information.'
            ], 403);
        }

        $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';

        if (!hash_equals($_SESSION['csrf_token'], $csrf)) {
            respond([
                'message' => 'Session verification failed.'
            ], 403);
        }

        $input = json_decode(
            file_get_contents('php://input'),
            true
        );

        if (!is_array($input)) {
            respond(['message' => 'Invalid request.'], 422);
        }

        $product = $input['code'] ?? '';

        if (!in_array($product, ['ribeye', 'wagyu'], true)) {
            respond(['message' => 'Invalid product.'], 422);
        }

        $days = $input['shelf_life_days'] ?? null;

        if ($days === '') {
            $days = null;
        }

        if ($days !== null) {
            $days = filter_var($days, FILTER_VALIDATE_INT, [
                'options' => [
                    'min_range' => 1,
                    'max_range' => 36500
                ]
            ]);

            if ($days === false) {
                respond([
                    'message' => 'Enter a valid shelf life in whole days.'
                ], 422);
            }
        }

        $limits = [
            'storage_temperature' => 80,
            'storage_condition' => 100,
            'storage_instructions' => 500,
            'shelf_life_source' => 255
        ];

        $values = [];

        foreach ($limits as $field => $limit) {
            $value = $input[$field] ?? '';

            if (!is_string($value) || strlen(trim($value)) > $limit) {
                respond([
                    'message' => 'Invalid or excessively long product information.'
                ], 422);
            }

            $values[$field] = trim($value) === ''
                ? null
                : trim($value);
        }

        if ($days !== null && !$values['shelf_life_source']) {
            respond([
                'message' => 'Specify the source of the shelf-life information.'
            ], 422);
        }

        $statement = $connection->prepare(
            'UPDATE products
             SET shelf_life_days = ?,
                 storage_temperature = ?,
                 storage_condition = ?,
                 storage_instructions = ?,
                 shelf_life_source = ?
             WHERE code = ? AND is_active = 1'
        );

        $statement->execute([
            $days,
            $values['storage_temperature'],
            $values['storage_condition'],
            $values['storage_instructions'],
            $values['shelf_life_source'],
            $product
        ]);
    } elseif ($method !== 'GET') {
        header('Allow: GET, POST');
        respond(['message' => 'Method not allowed.'], 405);
    }

    $products = $connection->query(
        "SELECT id, code, name, quantity_unit,
                shelf_life_days,
                storage_temperature,
                storage_condition,
                storage_instructions,
                shelf_life_source
         FROM products
         WHERE is_active = 1
         AND code IN ('ribeye', 'wagyu')
         ORDER BY id"
    )->fetchAll(PDO::FETCH_ASSOC);

    respond([
        'products' => $products,
        'canEdit' => $user['role'] === 'owner',
        'message' => $method === 'POST'
            ? 'Product information updated successfully.'
            : ''
    ]);

} catch (Throwable $error) {
    error_log($error->getMessage());

    respond([
        'message' => 'Unable to process product information.'
    ], 500);
}