<?php
require __DIR__ . '/session.php';
require __DIR__ . '/analytics.php';
require __DIR__ . '/forecast-model.php';

function steakForecastRows(PDO $connection, int $hubId, int $productId, string $today, bool $lock = false): array
{
    $statement = $connection->prepare('SELECT sale_date,quantity,data_status FROM daily_sales WHERE hub_id = ? AND product_id = ? AND sale_date <= ? ORDER BY sale_date' . ($lock ? ' FOR UPDATE' : ''));
    $statement->execute([$hubId,$productId,$today]);
    return $statement->fetchAll();
}

function steakLatestForecast(PDO $connection, int $hubId, int $productId): ?array
{
    $statement = $connection->prepare("SELECT * FROM forecast_runs WHERE hub_id = ? AND product_id = ? AND model_version = ? AND status = 'completed' ORDER BY id DESC LIMIT 1");
    $statement->execute([$hubId,$productId,STEAK_FORECAST_VERSION]);
    $row = $statement->fetch();
    return $row ?: null;
}

function steakForecastOutput(PDO $connection, array $product, array $run, string $hash, string $today): array
{
    $parameters = json_decode($run['parameters'] ?? '{}', true) ?: [];
    $selectedCandidate = $parameters['selected_candidate'] ?? '';
    $testMetrics = $parameters['candidates'][$selectedCandidate]['test'] ?? [];
    $statement = $connection->prepare('SELECT forecast_date,predicted_quantity FROM forecast_values WHERE run_id = ? ORDER BY forecast_date');
    $statement->execute([$run['id']]);
    $values = array_map(function ($value) { return ['date' => $value['forecast_date'],'quantityKg' => (float) $value['predicted_quantity']]; }, $statement->fetchAll());
    return ['runId' => (int) $run['id'], 'product' => $product['code'], 'label' => $product['name'], 'model' => $run['model_name'],'selectedCandidate' => $parameters['selected_candidate'] ?? null,'selectedTrainingWindowDays' => $parameters['selected_training_window_days'] ?? null, 'testPeriod' => $parameters['test_period'] ?? null,
'trainingStart' => $run['training_start'], 'trainingEnd' => $run['training_end'], 'forecastStart' => $run['forecast_start'], 'forecastEnd' => $run['forecast_end'], 'createdAt' => $run['created_at'], 'stale' => ($parameters['source_hash'] ?? '') !== $hash, 'historical' => $run['forecast_end'] < $today, 'metrics' => [
    
    'horizon_wape_percent' =>
        $testMetrics['horizon_wape_percent'] ?? null,
    'bias_percent' =>
        $testMetrics['bias_percent'] ?? null,

    'mae' => (float) $run['mae'],
    'rmse' => (float) $run['rmse'],
    'mape_percent' => $run['mape_percent'] === null
        ? null
        : (float) $run['mape_percent'],
    'wape_percent' => isset($testMetrics['wape_percent'])
        ? (float) $testMetrics['wape_percent']
        : null
], 'validationStart' => $run['validation_start'], 'validationEnd' => $run['validation_end'], 'selectionStart' => $parameters['selection_start'] ?? null, 'selectionEnd' => $parameters['selection_end'] ?? null, 'candidates' => $parameters['candidates'] ?? [], 'finalModelComputations' => ($_GET['computations'] ?? '') === '1' ? ($parameters['final_model_computations'] ?? null) : null, 'computationTraceAvailable' => isset($parameters['final_model_computations']), 'consecutiveDays' => $parameters['consecutive_days'] ?? null, 'discardedRecords' => $parameters['discarded_records'] ?? 0, 'zeroDaysExcludedFromMape' => $parameters['candidates'][$parameters['selected_candidate'] ?? '']['test']['zero_days_excluded_from_mape'] ?? null, 'values' => $values,'recommendedDemandPacks' => forecastPackCount(
    array_sum(array_column($values, 'quantityKg'))
),
'totalQuantityKg' => round(
    array_sum(array_column($values, 'quantityKg')),
    3
)];
}

try {
    $user = requireActiveUser();
    $method = $_SERVER['REQUEST_METHOD'];
    if (!in_array($method, ['GET','POST'], true)) {
        header('Allow: GET, POST');
        respond(['message' => 'Use GET or POST for forecasting.'], 405);
    }
    $connection = database();
    $hubId = (int) $connection->query("SELECT id FROM hubs WHERE code = 'sucat' AND is_active = 1")->fetchColumn();
    if (!$hubId) {
        respond(['message' => 'The Sucat hub is not configured.'], 422);
    }
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    $products = $connection->query("SELECT id,code,name,quantity_unit FROM products WHERE is_active = 1 AND code IN ('ribeye','wagyu') ORDER BY id")->fetchAll();
    $schemaReady = steakAnalyticsReady($connection);
    if ($method === 'GET') {
        $output = [];
        foreach ($products as $product) {
            $rows = steakForecastRows($connection, $hubId, (int) $product['id'], $today);
            $eligible = true;
            $reason = '';
            try {
                $series = forecastSeries($rows);
                if ($product['quantity_unit'] !== 'kg') {
                    throw new RuntimeException('Import this product with kg quantities before forecasting.');
                }
            } catch (RuntimeException $failure) {
                $eligible = false;
                $reason = $failure->getMessage();
            }
            $run = steakLatestForecast($connection, $hubId, (int) $product['id']);
            $output[] = ['product' => $product['code'], 'label' => $product['name'], 'eligible' => $eligible, 'reason' => $reason, 'latestSaleDate' => empty($rows) ? null : $rows[count($rows) - 1]['sale_date'], 'run' => $run ? steakForecastOutput($connection, $product, $run, forecastSourceHash($rows), $today) : null];
        }
        respond(['schemaReady' => $schemaReady, 'canGenerate' => $user['role'] === 'owner', 'horizonDays' => STEAK_FORECAST_HORIZON, 'minimumDays' => STEAK_FORECAST_MIN_DAYS, 'today' => $today, 'products' => $output]);
    }
    if ($user['role'] !== 'owner') {
        respond(['message' => 'Only the owner can generate forecasts.'], 403);
    }
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($csrf) || !hash_equals($_SESSION['csrf_token'], $csrf)) {
        respond(['message' => 'Session verification failed. Refresh and try again.'], 403);
    }
        session_write_close();

    if (!$schemaReady) {
        respond(['message' => 'Import database/forecast-analytics-update.sql into the existing database first.'], 422);
    }
    $input = json_decode(file_get_contents('php://input'), true);
    $code = is_array($input) ? ($input['product'] ?? '') : '';
    if (!is_string($code) || !in_array($code, ['all','ribeye','wagyu'], true)) {
        respond(['message' => 'Choose All Products, Ribeye, or Wagyu.'], 422);
    }
    $selected = array_values(array_filter($products, function ($product) use ($code) { return $code === 'all' || $product['code'] === $code; }));
    if (empty($selected)) {
        respond(['message' => 'No active products are available for forecasting.'], 422);
    }
    $prepared = [];
    foreach ($selected as $product) {
        if ($product['quantity_unit'] !== 'kg') {
            throw new RuntimeException($product['name'] . ': import kg quantities before forecasting.');
        }
        $rows = steakForecastRows($connection, $hubId, (int) $product['id'], $today);
        try {
            $series = forecastSeries($rows);
        } catch (RuntimeException $failure) {
            throw new RuntimeException($product['name'] . ': ' . $failure->getMessage());
        }
    $prior = steakLatestForecast(
        $connection,
        $hubId,
        (int) $product['id']
    );

    $priorParameters = $prior
        ? json_decode($prior['parameters'] ?? '{}', true)
        : [];

    $selectedCandidate = $priorParameters['selected_candidate'] ?? '';

    $hasDailyErrors = isset(
        $priorParameters['candidates'][$selectedCandidate]['test']['daily_errors']
    );

    $canReusePrior = $prior
        && ($priorParameters['source_hash'] ?? '') === $series['source_hash']
        && $hasDailyErrors
        && ($priorParameters['computation_trace_version'] ?? null) === 1
        && array_key_exists(
            'horizon_wape_percent',
            $priorParameters['candidates'][$selectedCandidate]['test'] ?? []
        )
        && array_key_exists(
            'bias_percent',
            $priorParameters['candidates'][$selectedCandidate]['test'] ?? []
        );

    $prepared[] = [
        'product' => $product,
        'series' => $series,
        'prior' => $canReusePrior ? $prior : null
    ];

    }

    set_time_limit(180);

    // Complete forecasting calculations before opening a database transaction.
    foreach ($prepared as $index => $item) {
        if (!$item['prior']) {
            $prepared[$index]['result'] = buildSteakForecast($item['series']);
        }
    }
    
    $saved = [];
    $newRuns = 0;

    $connection->beginTransaction();

    foreach ($prepared as $item) {
        $product = $item['product'];
        $series = $item['series'];
        if ($item['prior']) {
            $saved[] = steakForecastOutput($connection, $product, $item['prior'], $series['source_hash'], $today);
            continue;
        }
        $result = $item['result'];
        ensureSteakDates($connection, array_column($result['values'], 'date'));
        $statement = $connection->prepare("INSERT INTO forecast_runs (hub_id,product_id,model_name,model_version,training_start,training_end,forecast_start,forecast_end,validation_start,validation_end,mae,rmse,mape_percent,parameters,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'completed')");
        $statement->execute([$hubId,$product['id'],$result['model'],STEAK_FORECAST_VERSION,$result['trainingStart'],$result['trainingEnd'],$result['forecastStart'],$result['forecastEnd'],$result['validationStart'],$result['validationEnd'],$result['metrics']['mae'],$result['metrics']['rmse'],$result['metrics']['mape_percent'],json_encode($result['parameters'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
        $runId = (int) $connection->lastInsertId();
        $statement = $connection->prepare('INSERT INTO forecast_values (run_id,forecast_date,predicted_quantity) VALUES (?,?,?)');
        foreach ($result['values'] as $value) {
            $statement->execute([$runId,$value['date'],$value['quantityKg']]);
        }
        $run = steakLatestForecast($connection, $hubId, (int) $product['id']);
        $saved[] = steakForecastOutput($connection, $product, $run, $series['source_hash'], $today);
        $newRuns++;
    }
    $connection->commit();
    respond(['message' => $newRuns ? 'Forecast generated and saved.' : 'The saved forecast already matches the current sales. No duplicate run was created.', 'newRuns' => $newRuns, 'runs' => $saved]);
} catch (Throwable $failure) {
    if (isset($connection) && $connection->inTransaction()) {
        $connection->rollBack();
    }
    error_log('South Steak forecasting: ' . $failure->getMessage());
    respond(['message' => $failure instanceof RuntimeException && !($failure instanceof PDOException) ? $failure->getMessage() : 'The forecast could not be completed. No partial forecast was saved. Check the database and server logs.'], $failure instanceof RuntimeException && !($failure instanceof PDOException) ? 422 : 500);
}
