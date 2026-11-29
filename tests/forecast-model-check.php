<?php
require __DIR__ . '/../api/forecast-model.php';

function checkForecast(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

function exampleRows(int $count, string $type): array
{
    $start = forecastDate('2021-01-01');
    $rows = [];
    for ($i = 0; $i < $count; $i++) {
        $date = $start->modify('+' . $i . ' days');
        $quantity = $type === 'zero' ? 0.0 : 2 + $i * 0.05 + (int) $date->format('N');
        $rows[] = ['sale_date' => $date->format('Y-m-d'),'quantity' => $quantity,'data_status' => 'observed'];
    }
    return $rows;
}

$zero = buildSteakForecast(forecastSeries(exampleRows(1826, 'zero')));
checkForecast($zero['model'] === 'seasonal_naive_7', 'Zero-demand tie must use the seasonal baseline.');
checkForecast(array_sum(array_column($zero['values'], 'quantityKg')) === 0.0, 'Zero-demand forecasts must be zero.');
checkForecast($zero['metrics']['mape_percent'] === null, 'All-zero MAPE must be undefined.');
checkForecast($zero['metrics']['mae'] === 0.0 && $zero['metrics']['rmse'] === 0.0, 'All-zero MAE/RMSE must be zero.');

$rows = exampleRows(1826, 'trend');
$result = buildSteakForecast(forecastSeries($rows));

// Verify the new multi-month validation schedule.
$validationPeriods = $result['parameters']['validation_periods'];

$expectedMonths = [
    'March',
    'June',
    'September',
    'November',
    'December'
];

checkForecast(
    array_column($validationPeriods, 'month') === $expectedMonths,
    'Validation must include the five expected months.'
);

$totalOrigins = 0;

foreach ($validationPeriods as $period) {
    checkForecast(
        count($period['origins']) === 4,
        'Each validation month must have four forecast origins.'
    );

    checkForecast(
        $period['origins'] === [
            substr($period['origins'][0], 0, 8) . '01',
            substr($period['origins'][0], 0, 8) . '08',
            substr($period['origins'][0], 0, 8) . '15',
            substr($period['origins'][0], 0, 8) . '22'
        ],
        'Forecast origins must be on days 1, 8, 15 and 22.'
    );

    $totalOrigins += count($period['origins']);
}

checkForecast(
    $totalOrigins === 20,
    'Validation must contain exactly 20 forecast origins.'
);

// Verify all three regression training windows were evaluated.
$candidates = $result['parameters']['candidates'];

foreach ([365, 730, 1095] as $window) {
    checkForecast(
        isset($candidates['linear_regression_' . $window . 'd']),
        "The {$window}-day Linear Regression candidate is missing."
    );
}

// Verify equal weighting across validation months.
$monthlyMae = array_column(
    $candidates[$result['parameters']['selected_candidate']]['selection']['periods'],
    'mae'
);

$expectedMae = array_sum($monthlyMae) / count($monthlyMae);

checkForecast(
    abs(
        $candidates[$result['parameters']['selected_candidate']]['selection']['mae']
        - $expectedMae
    ) < 1.0e-10,
    'Overall validation MAE must equally weight all five months.'
);

// Verify validation forecasts do not overlap the final test.
$testStart = count($dates = array_column($rows, 'sale_date'))
    - STEAK_FORECAST_HORIZON;

foreach ($validationPeriods as $period) {
    foreach ($period['origins'] as $originDate) {
        $origin = forecastDateIndex($dates, $originDate);

        checkForecast(
            $origin + STEAK_FORECAST_HORIZON <= $testStart,
            'A validation forecast overlaps the final test period.'
        );
    }
}

checkForecast($result['model'] === 'linear_regression', 'A linear trend with weekday effects should select Linear Regression.');
checkForecast($result['metrics']['mae'] < 1.0e-7, 'Linear Regression should recover the deterministic trend.');
checkForecast(
    count($result['values']) === 28 &&
    $result['forecastStart'] > $result['trainingEnd'],
    'Forecasts must contain 28 future dates.'
);
$dates = array_column($rows, 'sale_date');
$values = array_column($rows, 'quantity');
$end = count($rows) - STEAK_FORECAST_HORIZON;
$before = forecastPredict('linear_regression', $dates, $values, $end, array_slice($dates, $end));
$changed = $values;
for ($i = $end; $i < count($changed); $i++) {
    $changed[$i] = 99999;
}
$after = forecastPredict('linear_regression', $dates, $changed, $end, array_slice($dates, $end));
checkForecast($before === $after, 'Predictions must not read future actual values.');

$changedRows = $rows;
for ($i = count($rows) - 28; $i < count($rows); $i++) {
    $changedRows[$i]['quantity'] = 999;
}
$changedResult = buildSteakForecast(forecastSeries($changedRows));
checkForecast($result['model'] === $changedResult['model'], 'Separate test targets must not influence model selection.');
foreach ($result['parameters']['candidates'] as $name => $candidate) {
    checkForecast(abs($candidate['selection']['mae'] - $changedResult['parameters']['candidates'][$name]['selection']['mae']) < 1.0e-10, 'Selection predictions must not use the separate test period.');
}

$short = exampleRows(195, 'zero');
try {
    forecastSeries($short);
    throw new LogicException('A short series was accepted.');
} catch (RuntimeException $failure) {
    checkForecast(strpos($failure->getMessage(), '196 consecutive') !== false, 'A short series should explain the minimum history.');
}
$gapped = exampleRows(224, 'zero');
$gapped[220]['data_status'] = 'missing';
try {
    forecastSeries($gapped);
    throw new LogicException('A missing day was treated as zero.');
} catch (RuntimeException $failure) {
    checkForecast(strpos($failure->getMessage(), '196 consecutive') !== false, 'Missing observations must break the training series.');
}
$leapDate = forecastDate('2024-02-29');

checkForecast(
    $leapDate->format('Y-m-d') === '2024-02-29',
    'Leap days must remain valid dates.'
);
$altered = $rows;
$altered[0]['quantity'] += 1;
checkForecast(forecastSourceHash($rows) !== forecastSourceHash($altered), 'Changing observed sales must change the forecast fingerprint.');
echo "Forecast model checks passed.\n";
