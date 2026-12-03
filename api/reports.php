<?php
require __DIR__ . '/session.php';
require __DIR__ . '/forecast-model.php';
require __DIR__ . '/analytics.php';

function reportDate(string $value): bool
{
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    return preg_match('/^\d{4}-\d{2}-\d{2}$/D', $value) && $date !== false && $date->format('Y-m-d') === $value;
}

try {
    requireActiveUser();
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        header('Allow: GET');
        respond(['message' => 'Use GET for reports.'], 405);
    }
    $connection = database();
    $hubId = $connection->query("SELECT id FROM hubs WHERE code = 'sucat'")->fetchColumn();
    if (!$hubId) {
        respond(['message' => 'The Sucat hub is not configured.'], 422);
    }
    $boundsQuery = $connection->prepare('SELECT MIN(sale_date) AS first_date,MAX(sale_date) AS last_date FROM daily_sales WHERE hub_id = ?');
    $boundsQuery->execute([$hubId]);
    $bounds = $boundsQuery->fetch();
    $defaultEnd = $bounds['last_date'] ?: date('Y-m-d');
    $defaultStart = substr($defaultEnd, 0, 7) . '-01';
    $start = $_GET['start'] ?? $defaultStart;
    $end = $_GET['end'] ?? $defaultEnd;
    $code = $_GET['product'] ?? 'all';
    if (!is_string($start) || !is_string($end) || !reportDate($start) || !reportDate($end) || $start > $end || !is_string($code)) {
        respond(['message' => 'Choose a valid product and date range.'], 422);
    }
    $products = $connection->query("SELECT id,code,name,quantity_unit FROM products WHERE is_active = 1 AND code IN ('ribeye','wagyu') ORDER BY id")->fetchAll();
    $selectedProducts = array_values(array_filter($products, function ($product) use ($code) {
        return $code === 'all' || $product['code'] === $code;
    }));
    if (empty($selectedProducts)) {
        respond(['message' => 'Product not found.'], 422);
    }
    $ids = array_column($selectedProducts, 'id');
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $salesSql = steakAnalyticsReady($connection)
        ? 'SELECT product_key AS product_id,sale_date,quantity_kg AS quantity,revenue_php AS revenue FROM fact_sales WHERE hub_key = ? AND product_key IN (' . $placeholders . ') AND sale_date BETWEEN ? AND ? ORDER BY sale_date,product_key'
        : 'SELECT product_id,sale_date,quantity,revenue FROM daily_sales WHERE hub_id = ? AND product_id IN (' . $placeholders . ') AND sale_date BETWEEN ? AND ? ORDER BY sale_date,product_id';
    $statement = $connection->prepare($salesSql);
    $statement->execute(array_merge([$hubId], $ids, [$start, $end]));
    $sales = $statement->fetchAll();
    $days = [];
    $productDays = array_fill_keys($ids, []);
    $shares = array_fill_keys($ids, 0);
    $quantityTotal = 0;
    $revenueTotal = 0;
    $missingCount = 0;
    foreach ($sales as $sale) {
        $date = $sale['sale_date'];
        $productDays[$sale['product_id']][$date]['actual'] = $sale['quantity'] === null ? null : (float) $sale['quantity'];
        if (!isset($days[$date])) {
            $days[$date] = ['actual' => 0, 'forecast' => null, 'sales' => 0, 'actual_count' => 0, 'revenue_count' => 0, 'forecast_count' => 0];
        }
        if ($sale['quantity'] !== null) {
            $days[$date]['actual'] += (float) $sale['quantity'];
            $days[$date]['actual_count']++;
// Descriptive Analysis
            // DEFENSE: TOTAL SALES QUANTITY
// Formula: Q_total = sum(q_i).
// q_i = recorded sales quantity for an observation.
// Aggregates sales within the selected report filters.
// Represents physical sales quantity, not monetary revenue.
            $quantityTotal += (float) $sale['quantity'];
        } else {
            $missingCount++;
        }
        if ($sale['revenue'] !== null) {
            $days[$date]['sales'] += (float) $sale['revenue'];
            $days[$date]['revenue_count']++;
// Descriptive Analysis
// DEFENSE: PRODUCT REVENUE CONTRIBUTION
// Aggregates each product's recorded revenue.
// Product revenue = sum of revenue for that product.
// Provides the numerical basis for product revenue comparison.
            $shares[$sale['product_id']] += (float) $sale['revenue'];
// Descriptive Analysis
// DEFENSE: TOTAL SALES REVENUE
// Formula: Revenue_total = sum(revenue_i).
// Adds recorded revenue within the selected reporting period.
// Uses available revenue records.
// Revenue is expressed in Philippine pesos.
            $revenueTotal += (float) $sale['revenue'];
        }
    }
    $forecastProducts = 0;
    $staleForecastProducts = 0;
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    foreach ($ids as $id) {
        $statement = $connection->prepare("SELECT id,parameters FROM forecast_runs WHERE hub_id = ? AND product_id = ? AND model_version = ? AND status = 'completed' AND forecast_start <= ? AND forecast_end >= ? ORDER BY created_at DESC,id DESC LIMIT 1");
        $statement->execute([$hubId, $id, STEAK_FORECAST_VERSION, $end, $start]);
        $run = $statement->fetch();
        if (!$run) {
            continue;
        }
        $parameters = json_decode($run['parameters'] ?? '{}', true) ?: [];
        $source = $connection->prepare('SELECT sale_date,quantity,data_status FROM daily_sales WHERE hub_id = ? AND product_id = ? AND sale_date <= ? ORDER BY sale_date');
        $source->execute([$hubId, $id, $today]);
        if (($parameters['source_hash'] ?? '') !== forecastSourceHash($source->fetchAll())) {
            $staleForecastProducts++;
            continue;
        }
        $runId = $run['id'];
        $statement = $connection->prepare('SELECT forecast_date,predicted_quantity FROM forecast_values WHERE run_id = ? AND forecast_date BETWEEN ? AND ? ORDER BY forecast_date');
        $statement->execute([$runId, $start, $end]);
        $values = $statement->fetchAll();
        if (!empty($values)) {
            $forecastProducts++;
        }
        foreach ($values as $value) {
            $date = $value['forecast_date'];
            $productDays[$id][$date]['forecast'] = (float) $value['predicted_quantity'];
            if (!isset($days[$date])) {
                $days[$date] = ['actual' => null, 'forecast' => null, 'sales' => null, 'actual_count' => 0, 'revenue_count' => 0, 'forecast_count' => 0];
            }
// Descriptive Analysis
// DEFENSE: COMBINED DAILY FORECASTED DEMAND
// Formula: Combined forecast = sum of product forecasts.
// Aggregates saved daily predictions across selected products.
// Retrieves predictions rather than fitting new models here.
// Used in the Actual vs Expected Demand report.
            $days[$date]['forecast'] = ($days[$date]['forecast'] ?? 0) + (float) $value['predicted_quantity'];
            $days[$date]['forecast_count']++;
        }
    }
    if (!empty($days)) {
        $dates = array_keys($days);
        $lastDate = max($dates);
        for ($cursor = new DateTimeImmutable(min($dates)); $cursor->format('Y-m-d') <= $lastDate; $cursor = $cursor->modify('+1 day')) {
            $date = $cursor->format('Y-m-d');
            if (!isset($days[$date])) {
                $days[$date] = ['actual' => null, 'forecast' => null, 'sales' => null, 'actual_count' => 0, 'revenue_count' => 0, 'forecast_count' => 0];
            }
        }
    }
    ksort($days);
    $demand = [];
    $trend = [];
    foreach ($days as $date => $day) {
        $demand[] = ['date' => $date, 'actual' => $day['actual_count'] === count($ids) ? $day['actual'] : null, 'forecast' => $day['forecast_count'] === count($ids) ? $day['forecast'] : null];
        if ($day['actual_count'] > 0) {
            $trend[] = ['date' => $date, 'sales' => $day['revenue_count'] === count($ids) ? $day['sales'] : null];
        }
    }
    $colors = ['ribeye' => '#f62e36', 'wagyu' => '#ffaa7f'];
    $demandSeries = array_map(function ($product) use ($days, $productDays, $colors) {
        $values = [];
        foreach ($days as $date => $day) {
            $record = $productDays[$product['id']][$date] ?? [];
            $values[] = ['date' => $date, 'actual' => $record['actual'] ?? null, 'forecast' => $record['forecast'] ?? null];
        }
        return ['id' => $product['code'], 'label' => $product['name'], 'color' => $colors[$product['code']], 'values' => $values];
    }, $selectedProducts);
    $shareOutput = array_map(function ($product) use ($shares, $colors) {
        return ['id' => $product['code'], 'label' => $product['name'], 'color' => $colors[$product['code']], 'value' => $shares[$product['id']]];
    }, $selectedProducts);
    $statement = $connection->prepare("SELECT COUNT(*) FROM import_issues i JOIN import_rows r ON r.id = i.import_row_id JOIN import_batches b ON b.id = r.batch_id WHERE b.dataset_type = 'sales' AND b.hub_id = ? AND i.resolved_at IS NULL");
    $statement->execute([$hubId]);
    $issueCount = (int) $statement->fetchColumn();

    $historicalSales = steakHistoricalSales(
        $connection,
        (int) $hubId
    );

    respond([
        'range' => ['start' => $start, 'end' => $end],
        'availableRange' => ['start' => $bounds['first_date'], 'end' => $bounds['last_date']],
        'products' => array_map(function ($p) {
                return [
                    'id' => $p['code'],
                    'productId' => (int) $p['id'],
                    'label' => $p['name'],
                    'quantityUnit' => $p['quantity_unit']
                ];
            }, $products),
        'demand' => $demand, 'demandSeries' => $demandSeries, 'trend' => $trend, 'shares' => $shareOutput,
        'summary' => ['quantityKg' => $quantityTotal, 'revenuePhp' => round($revenueTotal, 2), 'salesRecords' => count($sales), 'missingQuantityRecords' => $missingCount],
        'forecastStatus' => $forecastProducts === count($ids) ? 'available' : ($forecastProducts > 0 ? 'partial' : 'not_generated'),
        'unresolvedImportIssues' => $issueCount,
        'staleForecastProducts' => $staleForecastProducts,
        'historicalSales' => $historicalSales,
    ]);
} catch (Throwable $failure) {
    error_log('South Steak Station reports: ' . $failure->getMessage());
    respond(['message' => 'Unable to load the report. Check database settings and server logs.'], 500);
}
