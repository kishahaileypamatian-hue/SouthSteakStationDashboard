<?php

// DEFENSE: GENERAL FORECASTING PARAMETERS
// Forecast horizon = 28 days (four complete weekly cycles).
// Minimum historical observations = 1825 consecutive days.
// Training windows are evaluated using validation WAPE.
// Historical sales are used as a proxy for expected demand.

const STEAK_FORECAST_VERSION = 'daily-forecast-v16';
const STEAK_FORECAST_HORIZON = 28;
const STEAK_FORECAST_MIN_DAYS = 1825;

const STEAK_FORECAST_TRAINING_WINDOWS = [
    90, 180, 365, 730, 1095
];

const STEAK_FORECAST_VALIDATION_STEP = 1;

function forecastPackCount(float $value): int
{
    return max(0, (int) round($value, 0, PHP_ROUND_HALF_UP));
}

function forecastPythonExecutable(): string
{
    $configured = getenv('STEAK_PYTHON');
    $root = dirname(__DIR__);

    $candidates = array_filter([
        $configured,
        $root . '/venv/Scripts/python.exe',
        $root . '/venv/bin/python'
    ]);

    foreach ($candidates as $path) {
        if (is_file($path)) {
            return $path;
        }
    }

    throw new RuntimeException(
        'Python executable not found.'
    );
}

function forecastRunPython(
    array $dates,
    array $values,
    int $horizon,
    ?int $trainingWindowDays = null,
    int $seasonalPeriods = 7,
    ?array &$trace = null
): array {
    $python = forecastPythonExecutable();
    $script = dirname(__DIR__) . '/python/forecast.py';

    if (!file_exists($python)) {
        throw new RuntimeException('Python executable was not found.');
    }

    if (!file_exists($script)) {
        throw new RuntimeException('Python forecast script was not found.');
    }

    $process = proc_open(
        [$python, $script],
        [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w']
        ],
        $pipes
    );

    if (!is_resource($process)) {
        throw new RuntimeException('Could not start Python.');
    }

    $input = [
        'dates' => $dates,
        'values' => $values,
        'horizon' => $horizon,
        'training_window_days' => $trainingWindowDays,
        'seasonal_periods' => $seasonalPeriods,
        'include_trace' => $trace !== null
    ];

    fwrite($pipes[0], json_encode($input, JSON_THROW_ON_ERROR));
    fclose($pipes[0]);

    $output = stream_get_contents($pipes[1]);
    $error = stream_get_contents($pipes[2]);

    fclose($pipes[1]);
    fclose($pipes[2]);

    $status = proc_close($process);

    if ($status !== 0) {
        throw new RuntimeException(
            'Python forecasting failed: ' . trim($error ?: $output)
        );
    }

    $response = json_decode($output, true);

    if (
        !is_array($response) ||
        ($response['success'] ?? false) !== true ||
        !isset($response['result']['predictions']) ||
        !is_array($response['result']['predictions'])
    ) {
        throw new RuntimeException('Python returned an invalid forecast response.');
    }

    $predictions = $response['result']['predictions'];

    if (count($predictions) !== $horizon) {
        throw new RuntimeException('Python returned an incorrect number of predictions.');
    }

    foreach ($predictions as $prediction) {
        if (
            !is_numeric($prediction) ||
            !is_finite((float) $prediction) ||
            $prediction < 0
        ) {
            throw new RuntimeException('Python returned an invalid prediction.');
        }
    }

    if ($trace !== null) {
        if (!isset($response['result']['computation'])) {
            throw new RuntimeException('Python computation trace is missing.');
        }
        $trace = $response['result']['computation'];
    }
    return array_map('floatval', $predictions);
}




function forecastRunPythonBatch(array $requests): array
{
    if (empty($requests)) {
        return [];
    }

    $python = forecastPythonExecutable();
    $script = dirname(__DIR__) . '/python/forecast.py';

    if (!file_exists($python)) {
        throw new RuntimeException('Python executable was not found.');
    }

    if (!file_exists($script)) {
        throw new RuntimeException('Python forecast script was not found.');
    }

    $inputFile = tempnam(sys_get_temp_dir(), 'steak_input_');
    $outputFile = tempnam(sys_get_temp_dir(), 'steak_output_');
    $errorFile = tempnam(sys_get_temp_dir(), 'steak_error_');

    if (
        $inputFile === false ||
        $outputFile === false ||
        $errorFile === false
    ) {
        throw new RuntimeException('Could not create temporary Python files.');
    }

    try {
        $input = [
            'requests' => array_map(
                function ($request) {
                    $request['seasonal_periods'] =
                        $request['seasonal_periods'] ?? 7;

                    return $request;
                },
                $requests
            )
        ];

        $jsonInput = json_encode($input, JSON_THROW_ON_ERROR);

        if (file_put_contents($inputFile, $jsonInput) === false) {
            throw new RuntimeException('Could not write Python input file.');
        }

        $process = proc_open(
            [$python, $script],
            [
                0 => ['file', $inputFile, 'r'],
                1 => ['file', $outputFile, 'w'],
                2 => ['file', $errorFile, 'w']
            ],
            $pipes
        );

        if (!is_resource($process)) {
            throw new RuntimeException('Could not start Python batch process.');
        }

        $status = proc_close($process);

        $output = file_get_contents($outputFile);
        $error = file_get_contents($errorFile);

        if ($output === false) {
            throw new RuntimeException('Could not read Python output file.');
        }

        if ($status !== 0) {
            throw new RuntimeException(
                'Python batch forecasting failed: ' .
                trim($error ?: $output)
            );
        }

        $response = json_decode($output, true);

        if (
            !is_array($response) ||
            ($response['success'] ?? false) !== true ||
            !isset($response['results']) ||
            !is_array($response['results']) ||
            count($response['results']) !== count($requests)
        ) {
            throw new RuntimeException(
                'Python returned an invalid batch response. Details: ' .
                substr($output, 0, 2000)
            );
        }

        $allPredictions = [];

        foreach ($response['results'] as $index => $result) {
            if (
                !isset($result['predictions']) ||
                !is_array($result['predictions'])
            ) {
                throw new RuntimeException(
                    'Python returned invalid predictions for batch item ' . $index
                );
            }

            $horizon = $requests[$index]['horizon'];

            if (count($result['predictions']) !== $horizon) {
                throw new RuntimeException(
                    'Python returned an incorrect prediction count for batch item ' . $index
                );
            }

            foreach ($result['predictions'] as $prediction) {
                if (
                    !is_numeric($prediction) ||
                    !is_finite((float) $prediction) ||
                    $prediction < 0
                ) {
                    throw new RuntimeException(
                        'Python returned an invalid prediction for batch item ' . $index
                    );
                }
            }

            $allPredictions[] = array_map(
                'floatval',
                $result['predictions']
            );
        }

        return $allPredictions;

    } finally {
        if (is_file($inputFile)) {
            unlink($inputFile);
        }

        if (is_file($outputFile)) {
            unlink($outputFile);
        }

        if (is_file($errorFile)) {
            unlink($errorFile);
        }
    }
}




function forecastDate(string $value): DateTimeImmutable
{
    $date = DateTimeImmutable::createFromFormat(
        '!Y-m-d',
        $value,
        new DateTimeZone('Asia/Manila')
    );

    if ($date === false || $date->format('Y-m-d') !== $value) {
        throw new RuntimeException('Sales contain an invalid date.');
    }

    return $date;
}

function forecastSourceHash(array $rows): string
{
    $parts = [];

    foreach ($rows as $row) {
        $parts[] = $row['sale_date'] . '|' .
            ($row['quantity'] === null
                ? 'null'
                : number_format((float) $row['quantity'], 3, '.', '')
            ) . '|' . $row['data_status'];
    }

    return hash('sha256', implode("\n", $parts));
}


// DEFENSE: HISTORICAL DATA PREPROCESSING
// Prepares consecutive daily sales observations for forecasting.
// Observed zero sales are valid numerical inputs.
// Missing observations are not automatically treated as zero.
// Only finite, nonnegative sales quantities are accepted.
function forecastSeries(array $rows): array
{
    if (empty($rows)) {
        throw new RuntimeException('Import daily sales before generating a forecast.');
    }

    $last = $rows[count($rows) - 1];

    if ($last['quantity'] === null || $last['data_status'] !== 'observed') {
        throw new RuntimeException('The latest sales date needs an observed quantity before forecasting.');
    }

    $tail = [];
    $expected = forecastDate($last['sale_date']);

    for ($i = count($rows) - 1; $i >= 0; $i--) {
        $row = $rows[$i];

        if (
            $row['sale_date'] !== $expected->format('Y-m-d') ||
            $row['quantity'] === null ||
            $row['data_status'] !== 'observed'
        ) {
            break;
        }

        $value = (float) $row['quantity'];

        if (!is_finite($value) || $value < 0) {
            throw new RuntimeException('Sales quantities must be finite and non-negative.');
        }

        $tail[] = [
            'date' => $row['sale_date'],
            'quantity' => $value
        ];

        $expected = $expected->modify('-1 day');
    }

    $tail = array_reverse($tail);

    if (count($tail) < STEAK_FORECAST_MIN_DAYS) {
        throw new RuntimeException(
            'Forecasting requires at least ' .
            STEAK_FORECAST_MIN_DAYS .
            ' consecutive observed days ending on the latest sales date. Missing records are not treated as zero.'
        );
    }

    return [
        'days' => $tail,
        'source_hash' => forecastSourceHash($rows),
        'discarded_records' => count($rows) - count($tail)
    ];
}


// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - INDEPENDENT VARIABLES
// Uses 19 predictors and one intercept.
// 1 time trend
// 6 weekday indicators (Monday is the reference category)
// 2 annual seasonal features
// 2 semiannual seasonal features
// 3 December-specific indicators
// 3 historical sales lags: 7, 14, and 28 days
// 2 moving averages: previous 7 and 28 days
// Dependent variable: actual daily sales quantity.
function forecastFeatureNames(): array
{
    return [
        'intercept',
        'time_years',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday',
        'annual_sin',
        'annual_cos',
        'semiannual_sin',
        'semiannual_cos',
        'is_december',
        'december_20_28',
        'december_29_31',
        'lag_7',
        'lag_14',
        'lag_28',
        'mean_previous_7',
        'mean_previous_28'
    ];
}

// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - FEATURE COMPUTATION
// Converts calendar dates and historical sales into predictors.
// Time trend = day index / 365.25.
// Seasonal phase = 2 * pi * day_of_year / days_in_year.
// Annual seasonality = sin(phase), cos(phase).
// Semiannual seasonality = sin(2*phase), cos(2*phase).
// Moving average = sum of previous sales / number of days.
// Lag features use recorded or previously forecast sales.
function forecastFeatures(DateTimeImmutable $date, int $index, array $history): array
{
    if ($index < 28 || count($history) < $index) {
        throw new RuntimeException('Insufficient historical values for regression features.');
    }

    $weekday = (int) $date->format('N');
    $month = (int) $date->format('n');
    $day = (int) $date->format('j');

    $phase = 2 * M_PI * (int) $date->format('z') /
        ((int) $date->format('L') === 1 ? 366 : 365);

    $values = [1.0, $index / 365.25];

    for ($dayOfWeek = 2; $dayOfWeek <= 7; $dayOfWeek++) {
        $values[] = $weekday === $dayOfWeek ? 1.0 : 0.0;
    }

    $values = array_merge($values, [
        sin($phase),
        cos($phase),
        sin(2 * $phase),
        cos(2 * $phase),

        // December-specific seasonal features.
        $month === 12 ? 1.0 : 0.0,
        $month === 12 && $day >= 20 && $day <= 28 ? 1.0 : 0.0,
        $month === 12 && $day >= 29 ? 1.0 : 0.0,

        // Historical demand features.
        $history[$index - 7],
        $history[$index - 14],
        $history[$index - 28],
        array_sum(array_slice($history, $index - 7, 7)) / 7,
        array_sum(array_slice($history, $index - 28, 28)) / 28
    ]);

    return $values;
}

// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - MODEL FITTING
// Learns regression coefficients from historical sales.
// Selected training window for Wagyu Cubes: 730 days.
// Objective: minimize MSE + lambda * sum(beta_j^2).
// beta_0 = intercept.
// beta_j = fitted coefficient for predictor j.
// Coefficients are estimated, not manually assigned.
// The intercept is excluded from the ridge penalty.
function forecastFitRegression(
    array $dates,
    array $values,
    int $end,
    int $start = 28
): array {
    $features = [];
    $targets = [];
    $start = max(28, $start);

    for ($i = $start; $i < $end; $i++) {
        $features[] = forecastFeatures(
            forecastDate($dates[$i]),
            $i,
            $values
        );

        $targets[] = $values[$i];
    }

    $n = count($features);
    $p = count(forecastFeatureNames());

    if ($n < 56) {
        throw new RuntimeException('Not enough training examples for Linear Regression.');
    }

    $means = array_fill(0, $p, 0.0);
    $scales = array_fill(0, $p, 1.0);
    $columns = [];

    for ($j = 0; $j < $p; $j++) {
        $column = array_column($features, $j);

        if ($j > 0) {

// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - STANDARDIZATION
// Mean = sum of feature values / number of observations.
// Scale = sqrt(sum((x - mean)^2) / n).
// Standardized feature = (x - mean) / scale.
// Places predictors on comparable numerical scales.
// A near-zero scale is replaced with 1 to avoid division by zero.
            $means[$j] = array_sum($column) / $n;
            $squares = 0.0;

            foreach ($column as $value) {
                $squares += ($value - $means[$j]) ** 2;
            }

            $scale = sqrt($squares / $n);
            $scales[$j] = $scale > 1.0e-10 ? $scale : 1.0;

            $column = array_map(
                function ($value) use ($means, $scales, $j) {
                    return ($value - $means[$j]) / $scales[$j];
                },
                $column
            );
        }

        $columns[$j] = $column;
    }

        // Ridge regularization: penalize slopes,
        // but do not penalize the intercept.

// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - REGULARIZATION PARAMETER
// Lambda = 0.10, a manually specified fixed parameter.
// Penalizes large regression coefficients.
// Helps reduce model sensitivity and overfitting risk.
// Objective: MSE + lambda * sum(beta_j^2).
// The intercept is not penalized.
// This parameter was not independently optimized.
        $ridge = 0.10;
        $observedCount = $n;

        for ($j = 0; $j < $p; $j++) {
            for ($k = 1; $k < $p; $k++) {
                $columns[$j][] = $j === $k
                    ? sqrt($ridge * $observedCount)
                    : 0.0;
            }
        }

        $targets = array_merge(
            $targets,
            array_fill(0, $p - 1, 0.0)
        );

        $n += $p - 1;
// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - QR DECOMPOSITION
// Solves the augmented regularized least-squares system.
// Decomposes the feature matrix into orthogonal components.
// Used to estimate regression coefficients numerically.
// The following operations are part of actual model fitting.
        $q = [];
        $r = [];
        $kept = [];
        $projected = [];

    for ($j = 0; $j < $p; $j++) {
        $vector = $columns[$j];
        $projections = array_fill(0, count($q), 0.0);

        for ($pass = 0; $pass < 2; $pass++) {
            foreach ($q as $k => $basis) {
                $dot = 0.0;

                for ($i = 0; $i < $n; $i++) {
                    $dot += $basis[$i] * $vector[$i];
                }

                $projections[$k] += $dot;

                for ($i = 0; $i < $n; $i++) {
                    $vector[$i] -= $dot * $basis[$i];
                }
            }
        }

        $norm = sqrt(array_sum(array_map(
            function ($value) {
                return $value * $value;
            },
            $vector
        )));

        if ($norm <= 1.0e-9 * sqrt($n)) {
            continue;
        }

        $k = count($q);

        foreach ($projections as $row => $projection) {
            $r[$row][$k] = $projection;
        }

        $r[$k][$k] = $norm;

        $q[$k] = array_map(
            function ($value) use ($norm) {
                return $value / $norm;
            },
            $vector
        );

        $kept[$k] = $j;
        $dot = 0.0;

        for ($i = 0; $i < $n; $i++) {
            $dot += $q[$k][$i] * $targets[$i];
        }

        $projected[$k] = $dot;
    }

// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - COEFFICIENT SOLUTION
// Back substitution solves the triangular system R*beta = Q^T*y.
// Produces the fitted regression coefficients.
// These coefficients are used in the final forecasting equation.
    $solution = array_fill(0, count($kept), 0.0);

    for ($k = count($kept) - 1; $k >= 0; $k--) {
        $value = $projected[$k];

        for ($j = $k + 1; $j < count($kept); $j++) {
            $value -= ($r[$k][$j] ?? 0) * $solution[$j];
        }

        $solution[$k] = $value / $r[$k][$k];
    }

    $coefficients = array_fill(0, $p, 0.0);

    foreach ($kept as $k => $j) {
        $coefficients[$j] = $solution[$k];
    }

    return [
        'coefficients' => $coefficients,
        'means' => $means,
        'scales' => $scales,
        'rank' => count($kept),
        'training_examples' => $observedCount,
        'ridge_penalty_per_observation' => $ridge
    ];
}

// MODEL 5 — Croston's Method
// DEFENSE: INTERMITTENT DEMAND - MODEL FITTING
// Fits Croston, SBA, and TSB forecasting models.
// Designed for irregular sales with zero-sales periods.
// Separately estimates nonzero demand size and either
// demand intervals or demand occurrence probability.
// Training windows are compared using validation WAPE.
// All-zero training observations produce zero forecasts.
function forecastFitIntermittent(
    string $model,
    array $values,
    int $end,
    ?int $trainingWindowDays = null
): array {
    $start = $trainingWindowDays === null
        ? 0
        : max(0, $end - $trainingWindowDays);

    $trainingValues = array_slice(
        $values,
        $start,
        $end - $start
    );

    if (empty($trainingValues)) {
        throw new RuntimeException(
            'Intermittent-demand model requires training observations.'
        );
    }

// MODEL 5 — Croston's Method
// DEFENSE: INTERMITTENT DEMAND - FIXED PARAMETERS
// Alpha = 0.10 for demand size and interval smoothing.
// Beta = 0.10 for TSB probability smoothing.
// Gives 10% weight to new information and 90% to
// the previously estimated value.
// These are manually fixed parameters, not optimized values.
    $alpha = 0.1;
    $beta = 0.1;

    $positiveValues = array_values(array_filter(
        $trainingValues,
        function ($value) {
            return $value > 0;
        }
    ));

    // No historical demand: forecast zero.
    if (empty($positiveValues)) {
        return [
            'forecast' => 0.0,
            'zero_demand_shortcut' => true,
            'alpha' => $alpha,
            'beta' => $beta
        ];
    }


// MODEL 5 — Croston's Method
    // DEFENSE: CROSTON AND SBA - MODEL INITIALIZATION
// z = estimated nonzero demand size.
// p = estimated interval between sales occurrences.
// Initialize z using the first positive sales observation.
// Initialize p using the number of days up to that observation.
// Both estimates are updated when positive sales occur.
    // Croston and SBA.
    if ($model === 'croston' || $model === 'sba') {
        $firstDemandIndex = null;

        foreach ($trainingValues as $index => $value) {
            if ($value > 0) {
                $firstDemandIndex = $index;
                break;
            }
        }

        $demandSize = (float) $trainingValues[$firstDemandIndex];
        $interval = (float) ($firstDemandIndex + 1);
        $periodsSinceDemand = 0;
        $lastObservedInterval = null;

        foreach (
            array_slice($trainingValues, $firstDemandIndex + 1)
            as $value
        ) {
            $periodsSinceDemand++;

            if ($value > 0) {

// MODEL 5 — Croston's Method
// DEFENSE: CROSTON - DEMAND SIZE COMPUTATION
// Formula: z_new = z_old + alpha * (y - z_old)
// z_old = previous estimated demand size.
// y = latest nonzero sales quantity.
// alpha = 0.10.
// Example: 5 + 0.10 * (8 - 5) = 5.3 kg.
                $demandSize += $alpha * ($value - $demandSize);

                $lastObservedInterval = $periodsSinceDemand;

// MODEL 5 — Croston's Method
// DEFENSE: CROSTON - DEMAND INTERVAL COMPUTATION
// Formula: p_new = p_old + alpha * (q - p_old)
// p_old = previously estimated interval.
// q = observed number of days since the last positive sale.
// alpha = 0.10.
// Example: 3 + 0.10 * (5 - 3) = 3.2 days.
                $interval += $alpha * (
                    $periodsSinceDemand - $interval
                );

                $periodsSinceDemand = 0;
            }
        }


// MODEL 5 — Croston's Method
// DEFENSE: CROSTON - FINAL FORECAST COMPUTATION
// Formula: y_hat = z / p
// z = smoothed nonzero demand size in kg.
// p = smoothed demand interval in days.
// Example: 5.3 / 3.2 = 1.65625 kg per day.
// The final estimate is repeated for all 28 future days.
        $forecast = $interval > 0
            ? $demandSize / $interval
            : 0.0;

        if ($model === 'sba') {
// MODEL 6 — Syntetos-Boylan Approximation (SBA)
        // DEFENSE: SBA - MATHEMATICAL FORECAST COMPUTATION
// Formula: y_hat = (1 - alpha/2) * (z/p)
// Uses the same fitted demand size and interval as Croston.
// Alpha = 0.10.
// Correction factor = 1 - (0.10/2) = 0.95.
// Example: 0.95 * (6/3) = 1.9 kg per day.
// Correction is intended to reduce Croston's positive bias.
// Produces a constant daily forecast across the horizon.
            $forecast *= (1 - ($alpha / 2));
        }

        return [
            'forecast' => max(0.0, $forecast),
            'z' => $demandSize,
            'p' => $interval,
            'days_since_last_demand' => $periodsSinceDemand,
            'last_observed_q' => $lastObservedInterval,
            'alpha' => $alpha,
            'beta' => $beta
        ];
    }

    // Teunter-Syntetos-Babai.
// MODEL 7 — Teunter-Syntetos-Babai (TSB)
// DEFENSE: TSB - MODEL FITTING
// TSB estimates demand size and occurrence probability.
// Unlike Croston, p represents probability, not days.
// Alpha = 0.10 for smoothing demand size.
// Beta = 0.10 for smoothing occurrence probability.
// Probability is updated even during zero-sales days.
// Demand size is updated only when positive sales occur.
    if ($model === 'tsb') {
        $firstDemandIndex = null;

        foreach ($trainingValues as $index => $value) {
            if ($value > 0) {
                $firstDemandIndex = $index;
                break;
            }
        }

// MODEL 7 — Teunter-Syntetos-Babai (TSB)
// DEFENSE: TSB - INITIAL PROBABILITY
// Initial probability = 1 / days until first positive sale.
// Example: First positive sale occurred on day 4.
// Initial probability = 1/4 = 0.25 or 25%.
        $probability = 1.0 / ($firstDemandIndex + 1);

        $demandSize = (float) $trainingValues[$firstDemandIndex];

        for ($i = $firstDemandIndex + 1; $i < count($trainingValues); $i++) {
            $value = (float) $trainingValues[$i];

// MODEL 7 — Teunter-Syntetos-Babai (TSB)
// DEFENSE: TSB - DEMAND OCCURRENCE INDICATOR
// I_t = 1 when actual sales are greater than zero.
// I_t = 0 when actual sales are zero.
// Used to update the probability of demand occurrence.
            $occurrence = $value > 0 ? 1.0 : 0.0;

// MODEL 7 — Teunter-Syntetos-Babai (TSB)
// DEFENSE: TSB - PROBABILITY SMOOTHING
// Formula: p_new = p_old + beta * (I_t - p_old)
// p_old = previous estimated demand probability.
// I_t = actual demand occurrence indicator (0 or 1).
// Beta = 0.10.
// Example with zero sales:
// 0.40 + 0.10 * (0 - 0.40) = 0.36.
// Demand probability decreases during zero-sales periods.
            $probability += $beta * (
                $occurrence - $probability
            );

            if ($value > 0) {

            // MODEL 7 — Teunter-Syntetos-Babai (TSB)
// DEFENSE: TSB - DEMAND SIZE SMOOTHING
// Formula: z_new = z_old + alpha * (y - z_old)
// z = estimated nonzero demand size.
// y = latest positive sales quantity.
// Alpha = 0.10.
// Updated only when actual sales are greater than zero.
                $demandSize += $alpha * (
                    $value - $demandSize
                );
            }
        }

        return [
// MODEL 7 — Teunter-Syntetos-Babai (TSB)
    // DEFENSE: TSB - FINAL FORECAST EQUATION
// Formula: y_hat = p * z
// p = estimated probability of demand occurrence.
// z = estimated nonzero demand size in kg.
// Example: 0.40 * 6 = 2.4 kg per day.
// The final fitted estimate is repeated for 28 future days.
// Future probability is not reduced without new observations.
            'forecast' => max(0.0, $probability * $demandSize),
            'p' => $probability,
            'z' => $demandSize,
            'alpha' => $alpha,
            'beta' => $beta
        ];
    }

        throw new RuntimeException(
            'Unsupported intermittent-demand model.'
        );
    }

// Forecasting model evaluation
// DEFENSE: FORECAST MODEL TRAINING
// Routes each model to its appropriate fitting procedure.
// Ridge regression estimates regression coefficients.
// Croston, SBA, and TSB estimate smoothed demand states.
// Holt-Winters fitting is performed in Python.
// Mean, annual seasonal, and naive calculations
// do not require a separate fitted regression model.
function forecastTrain(
    string $model,
    array $dates,
    array $values,
    int $end,
    ?int $trainingWindowDays = null
): ?array {
    if ($trainingWindowDays !== null && $trainingWindowDays <= 0) {
        throw new RuntimeException('Training window must be positive.');
    }

    if (in_array($model, ['recent_mean', 'annual_scaled'], true)) {
    return null;
}

    if ($model === 'linear_regression') {
        $start = $trainingWindowDays === null
            ? 28
            : max(0, $end - $trainingWindowDays);

        return forecastFitRegression(
            $dates,
            $values,
            $end,
            $start
        );
    }


    if (in_array($model, ['croston', 'sba', 'tsb'], true)) {
        return forecastFitIntermittent(
            $model,
            $values,
            $end,
            $trainingWindowDays
        );
    }

    if (
        $model === 'seasonal_naive_7' ||
        $model === 'holt_winters_7' ||
        $model === 'holt_winters_365'
    ) {
        return null;
    }

    throw new RuntimeException('Unsupported forecasting model.');
}

// Forecasting model evaluation
// DEFENSE: FORECAST MODEL PREDICTION
// Generates future daily quantities using the selected model.
// Uses the model-specific equation and numerical parameters.
// Produces predictions for the specified forecast dates.
// Records actual numerical substitutions when tracing is enabled.
// Does not use future actual sales as prediction inputs.
function forecastPredict(
    string $model,
    array $dates,
    array $values,
    int $end,
    array $futureDates,
    ?array $fit = null,
    ?int $trainingWindowDays = null,
    ?array &$trace = null
): array {
    $history = array_slice($values, 0, $end);
    $predictions = [];

        // Recent mean forecasting
    if ($model === 'recent_mean') {
        $recent = array_slice(
            $history,
            -($trainingWindowDays ?? 28)
        );

// MODEL 3 — Recent Mean
// DEFENSE: RECENT MEAN - MATHEMATICAL COMPUTATION
// Formula: y_hat = R / n
// R = total sales during the selected historical window.
// n = number of days in the selected window.
// Evaluated windows: 28, 90, 180, and 365 days.
// Example: 180 kg / 90 days = 2 kg per day.
// The same average is used for all 28 forecast days.
// Serves as a simple baseline for model comparison.
        $mean = array_sum($recent) / count($recent);
        if ($trace !== null) {
            $trace = ['formula' => 'y_hat = R / n',
                'symbols' => ['y_hat'=>'predicted daily kg','R'=>'sum of training sales (kg)','n'=>'number of training days'],
                'fitted_parameters' => ['R'=>array_sum($recent),'n'=>count($recent),'mean'=>$mean],
                'daily' => array_fill(0, count($futureDates), ['substitution'=>array_sum($recent).' / '.count($recent),'raw_prediction'=>$mean])];
        }
        return array_fill(0, count($futureDates), $mean);
    }

    //MODEL 1 — Trend-Adjusted Annual Seasonal
    // DEFENSE: ANNUAL SEASONAL - TRAINING WINDOW
// Evaluated scaling windows: 90, 180, and 365 days.
// The best validation window for Ribeye was 180 days.
// The scaling window is selected through validation WAPE.
// 90 days is the fallback window when none is specified.
    // Trend-adjusted annual seasonal forecasting
    if ($model === 'annual_scaled') {
        $window = $trainingWindowDays ?? 90;

        if ($end < 365 + $window) {
            throw new RuntimeException(
                'Annual model requires at least one year plus its scaling window.'
            );
        }

        $recent = array_slice($history, -$window);

        $prior = array_slice(
            $history,
            -365 - $window,
            $window
        );

// MODEL 1 — Trend-Adjusted Annual Seasonal
// DEFENSE: ANNUAL SEASONAL - SCALING FACTOR COMPUTATION
// Formula: k = R / P
// R = total sales during the recent scaling window.
// P = total sales during the window shifted 365 days back.
// k = scaling factor that adjusts historical sales.
// k > 1 indicates increased sales between comparison windows.
// k < 1 indicates decreased sales between comparison windows.
// If P = 0, the recent mean is used as a fallback.

        $priorTotal = array_sum($prior);

        $factor = $priorTotal > 0
            ? array_sum($recent) / $priorTotal
            : null;

        $lookup = array_combine(
            array_slice($dates, 0, $end),
            $history
        );

        if ($trace !== null) {
            $trace = ['formula'=>'y_hat(t) = max(0, k * A_t); fallback R/n',
                'symbols'=>['y_hat'=>'forecast kg','t'=>'forecast date','k'=>'R/P scaling factor','R'=>'recent total kg','P'=>'total kg in window shifted 365 days back','A_t'=>'same calendar date previous year sales kg','n'=>'window days'],
                'fitted_parameters'=>['R'=>array_sum($recent),'P'=>$priorTotal,'k'=>$factor,'n'=>count($recent),'fallback_mean'=>array_sum($recent)/count($recent)],'daily'=>[]];
        }


        // MODEL 1 — Trend-Adjusted Annual Seasonal
        // DEFENSE: ANNUAL SEASONAL - DAILY FORECAST EQUATION
// Formula: y_hat(t) = max(0, k * A_t)
// k = computed scaling factor.
// A_t = actual sales on the same calendar date last year.
// Example: 2.243169 * 10 = 22.43169 kg.
// If last year's sales were zero, the forecast is zero.
// Uses the recent mean if the historical reference is missing.
// Repeats this computation for each of the 28 forecast dates.
        foreach ($futureDates as $date) {
            $previous = forecastDate($date)
                ->modify('-1 year')
                ->format('Y-m-d');

            $predictions[] =
                $factor !== null && isset($lookup[$previous])
                ? max(0.0, $lookup[$previous] * $factor)
                : array_sum($recent) / count($recent);
            if ($trace !== null) {
                $useAnnual = $factor !== null && isset($lookup[$previous]);
                $trace['daily'][] = ['reference_date'=>$previous,'A_t'=>$lookup[$previous] ?? null,
                    'fallback'=>!$useAnnual,
                    'substitution'=>$useAnnual ? $factor.' * '.$lookup[$previous] : array_sum($recent).' / '.count($recent),
                    'raw_prediction'=>end($predictions)];
            }
        }

        return $predictions;
    }

    if (in_array($model, ['holt_winters_7', 'holt_winters_365'], true)) {
        $trainingDates = array_slice($dates, 0, $end);
        $trainingValues = array_slice($values, 0, $end);

// MODELS 8 AND 9 — Weekly and Annual Holt-Winters
        // DEFENSE: HOLT WINTERS - SEASONAL PERIOD
// Annual Holt-Winters: m = 365 days.
// Weekly Holt-Winters: m = 7 days.
// Both models use additive level, trend, and seasonality.
// Actual fitting and forecasting are performed in
// python/forecast.py using the Statsmodels library.
        $seasonalPeriods = $model === 'holt_winters_365' ? 365 : 7;

        return forecastRunPython(
            $trainingDates,
            $trainingValues,
            count($futureDates),
            $trainingWindowDays,
            $seasonalPeriods,
            $trace
        );
    }

    if ($fit === null) {
        $fit = forecastTrain(
            $model,
            $dates,
            $values,
            $end,
            $trainingWindowDays
        );
    }


    if (in_array($model, ['croston', 'sba', 'tsb'], true)) {
        $prediction = (float) $fit['forecast'];

        if (!is_finite($prediction) || $prediction < 0) {
            throw new RuntimeException(
                'Intermittent-demand model produced an invalid forecast.'
            );
        }

        if ($trace !== null) {
            $zero = $fit['zero_demand_shortcut'] ?? false;
            $formula = $model === 'tsb' ? 'y_hat = p*z' : ($model === 'sba' ? 'y_hat = (1-alpha/2)*z/p' : 'y_hat = z/p');
            $sub = $zero ? '0 (all training observations zero)' : ($model === 'tsb' ? $fit['p'].' * '.$fit['z'] : ($model === 'sba' ? '(1 - '.$fit['alpha'].' / 2) * ' : '').$fit['z'].' / '.$fit['p']);
            $trace = ['formula'=>$formula,'symbols'=>['y_hat'=>'predicted daily kg','z'=>'smoothed positive demand size kg','p'=>$model==='tsb'?'smoothed demand occurrence probability':'smoothed interval between demand events (days)','q_t'=>'observed interval in Croston/SBA (days)','alpha'=>'fixed size/interval smoothing','beta'=>'fixed occurrence smoothing (TSB)'],
                'fitted_parameters'=>array_intersect_key($fit,array_flip(['z','p','zero_demand_shortcut','days_since_last_demand','last_observed_q'])),
                'fixed_parameters'=>['alpha'=>$fit['alpha'],'beta'=>$model==='tsb'?$fit['beta']:null,'sba_correction'=>$model==='sba'?1-$fit['alpha']/2:null],
                'daily'=>array_fill(0,count($futureDates),['substitution'=>$sub,'raw_prediction'=>$prediction])];
        }
        return array_fill(0, count($futureDates), $prediction);
    }



    if ($trace !== null) {
        $trace = $model === 'seasonal_naive_7' ? ['formula'=>'y_hat(t) = y(t-7)', 'symbols'=>['y_hat'=>'forecast kg','t'=>'forecast date','y(t-7)'=>'observed or previously forecast quantity 7 days earlier'], 'fixed_parameters'=>['m'=>7], 'daily'=>[]] :
            ['formula'=>'y_hat(t) = max(0, beta_0 + sum(beta_j * (x_j-mu_j)/sigma_j))',
            'symbols'=>['y_hat'=>'forecast kg','t'=>'forecast date','j'=>'feature index 1..19','beta_0'=>'intercept','beta_j'=>'fitted coefficient','x_j'=>'raw feature value','mu_j'=>'training feature mean','sigma_j'=>'training feature scale','x_standardized'=>'(x_j-mu_j)/sigma_j','lambda'=>'ridge penalty per observation'],
            'fitted_parameters'=>$fit, 'feature_names'=>forecastFeatureNames(), 'fixed_parameters'=>['lambda'=>0.10], 'daily'=>[]];
    }
    foreach ($futureDates as $offset => $date) {
        $index = $end + $offset;

        if ($model === 'seasonal_naive_7') {
// MODEL 4 — Weekly Seasonal Naive
        // DEFENSE: WEEKLY SEASONAL NAIVE - DAILY COMPUTATION
// Formula: y_hat(t) = y(t-7)
// Seasonal period m = 7 days.
// Uses the sales quantity from seven days earlier.
// Example: Last Monday sold 5 kg, so next Monday = 5 kg.
// Beyond the first week, previously forecast values are reused.
// Repeats the seven-day pattern four times for 28 days.
// Serves as the seasonal baseline model.
            $predicted = $history[$index - 7];
            if ($trace !== null) {
                $ref = $index - 7;
                $trace['daily'][] = ['reference_date'=>$ref < $end ? $dates[$ref] : $futureDates[$ref-$end], 'reference_type'=>$ref < $end ? 'observed' : 'recursive forecast', 'substitution'=>(string)$predicted,'raw_prediction'=>$predicted];
            }
        } elseif ($model === 'linear_regression') {
            $features = forecastFeatures(
                forecastDate($date),
                $index,
                $history
            );

            $predicted = 0.0;
            $terms = [];

// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RIDGE REGRESSION - DAILY FORECAST COMPUTATION
// Formula: y_hat = beta_0 + sum(beta_j * x_standardized_j).
// x_standardized_j = (x_j - mean_j) / scale_j.
// Each predictor is multiplied by its fitted coefficient.
// All contributions are added to the intercept.
// The calculation is repeated for each forecast date.
// Negative predictions are clipped to zero afterward.
            foreach ($features as $j => $value) {
                if ($j === 0) {
                    $predicted += $fit['coefficients'][$j] * $value;
                } else {
                    $predicted += $fit['coefficients'][$j] *
                        (($value - $fit['means'][$j]) / $fit['scales'][$j]);
                }
                if ($trace !== null) {
                    $standard = $j === 0 ? $value : (($value-$fit['means'][$j])/$fit['scales'][$j]);
                    $terms[] = ['j'=>$j,'feature'=>$trace['feature_names'][$j],'beta'=>$fit['coefficients'][$j], 'x'=>$value,'mu'=>$fit['means'][$j],'sigma'=>$fit['scales'][$j],'x_standardized'=>$standard,'contribution'=>$fit['coefficients'][$j]*$standard];
                }
            }
            if ($trace !== null) {
                $trace['daily'][] = ['terms'=>$terms,'substitution'=>implode(' + ',array_map(function($term){return '('.$term['beta'].' * '.$term['x_standardized'].')';},$terms)), 'raw_prediction'=>$predicted];
            }
        } else {
            throw new RuntimeException('Unsupported forecasting model.');
        }

        if (!is_finite($predicted) || $predicted > 999999999) {
            throw new RuntimeException('The fitted model produced an unstable forecast.');
        }


        $predicted = max(0.0, (float) $predicted);
        $predictions[] = $predicted;

// MODEL 2 — Ridge-Regularized Linear Regression
// DEFENSE: RECURSIVE MULTI-STEP FORECASTING
// Appends the generated prediction to the available history.
// Future lag features may use previous forecasted quantities.
// This allows forecasting beyond the first future day.
// No unknown future actual sales are used as model inputs.
        $history[] = $predicted;

    }

    return $predictions;
}


// Forecasting model evaluation
// DEFENSE: FORECAST EVALUATION - MATHEMATICAL METRICS
// A = actual sales; F = forecasted sales.
// n = number of evaluated observations.
//
// MAE = sum(abs(A-F)) / n
// RMSE = sqrt(sum((A-F)^2) / n)
// MAPE = 100 * mean(abs(A-F)/A), for A > 0
// Daily WAPE = 100 * sum(abs(A-F)) / sum(A)
//
// Lower error values indicate better forecast performance.
// MAPE excludes individual zero-sales observations.
// WAPE requires the total actual sales to be positive.
function forecastMetrics(array $actual, array $predicted): array
{
    $n = count($actual);

    if ($n === 0 || count($predicted) !== $n) {
        throw new RuntimeException('Forecast evaluation requires matched actual and predicted values.');
    }

    $absolute = 0.0;
    $squared = 0.0;
    $percentage = 0.0;
    $actualTotal = 0.0;
    $nonzero = 0;

    foreach ($actual as $i => $value) {

// Forecasting model evaluation
// DEFENSE: DAILY FORECAST ERROR COMPUTATION
// Signed error = Forecast - Actual.
// Absolute error = abs(Forecast - Actual).
// Squared error = (Forecast - Actual)^2.
// These values are accumulated for MAE, RMSE, and WAPE.
        $error = $predicted[$i] - $value;

        $absolute += abs($error);
        $squared += $error * $error;
        $actualTotal += $value;

        if ($value > 0) {

// Forecasting model evaluation
// DEFENSE: MAPE COMPUTATION
// Percentage error = abs(Forecast - Actual) / Actual * 100.
// Only nonzero actual observations are included.
// Prevents division by zero on zero-sales days.
            $percentage += abs($error) / $value * 100;
            $nonzero++;
        }
    }

    return [
        'mae' => $absolute / $n,
        'rmse' => sqrt($squared / $n),
        'mape_percent' => $nonzero ? $percentage / $nonzero : null,
        'wape_percent' => $actualTotal > 0
            ? ($absolute / $actualTotal) * 100
            : null,
        'days' => $n,
        'mape_days' => $nonzero,
        'zero_days_excluded_from_mape' => $n - $nonzero
    ];
}

function forecastEvaluate(
    string $model,
    array $dates,
    array $values,
    int $start,
    int $end,
    ?int $trainingWindowDays = null,
    bool $includeDailyErrors = false
): array {
    $actual = [];
    $predicted = [];
    $dailyErrors = [];

    for (
        $origin = $start;
        $origin + STEAK_FORECAST_HORIZON <= $end;
        $origin += STEAK_FORECAST_VALIDATION_STEP
    ) {
        $futureDates = array_slice(
            $dates,
            $origin,
            STEAK_FORECAST_HORIZON
        );

        $originActual = array_slice(
            $values,
            $origin,
            STEAK_FORECAST_HORIZON
        );

        $originPredicted = forecastPredict(
            $model,
            $dates,
            $values,
            $origin,
            $futureDates,
            null,
            $trainingWindowDays
        );

        $actual = array_merge($actual, $originActual);
        $predicted = array_merge($predicted, $originPredicted);

        if ($includeDailyErrors) {
            foreach ($futureDates as $i => $date) {
                $signedError = $originPredicted[$i] - $originActual[$i];

                $dailyErrors[] = [
                    'date' => $date,
                    'actual' => $originActual[$i],
                    'predicted' => round($originPredicted[$i], 3),
                    'absolute_error' => round(abs($signedError), 3),
                    'signed_error' => round($signedError, 3)
                ];
            }
        }
    }

    if (empty($actual)) {
        throw new RuntimeException(
            'Insufficient observations for forecast evaluation.'
        );
    }

    $metrics = forecastMetrics($actual, $predicted);

    if ($includeDailyErrors) {
        $metrics['daily_errors'] = $dailyErrors;
    }

    return $metrics;
}


// Forecasting model evaluation
// DEFENSE: ROLLING-ORIGIN FORECAST VALIDATION
// Models are evaluated using historical 28-day windows.
// Each forecast uses only observations before its origin.
// Historical future observations serve as actual outcomes.
// The same evaluation periods are used for model comparison.
// Validation results determine model and window selection.
function forecastEvaluatePeriods(
    string $model,
    array $dates,
    array $values,
    array $periods,
    ?int $trainingWindowDays = null,
    bool $includeDailyErrors = false
): array {
    $validationCases = [];
    $batchRequests = [];

    // Prepare all validation requests first.
    foreach ($periods as $periodIndex => $period) {
        $validationCases[$periodIndex] = [];

        foreach ($period['origins'] as $originDate) {
            $origin = forecastDateIndex($dates, $originDate);

            if ($origin + STEAK_FORECAST_HORIZON > count($dates)) {
                throw new RuntimeException(
                    "Insufficient future observations for origin: {$originDate}"
                );
            }

            $futureDates = array_slice(
                $dates,
                $origin,
                STEAK_FORECAST_HORIZON
            );

            $actual = array_slice(
                $values,
                $origin,
                STEAK_FORECAST_HORIZON
            );

            $case = [
                'origin_date' => $originDate,
                'actual' => $actual,
                'predicted' => null
            ];

            if (in_array($model, ['holt_winters_7', 'holt_winters_365'], true)) {
                $seasonalPeriods = $model === 'holt_winters_365' ? 365 : 7;

                $batchRequests[] = [
                    'dates' => array_slice($dates, 0, $origin),
                    'values' => array_slice($values, 0, $origin),
                    'horizon' => STEAK_FORECAST_HORIZON,
                    'training_window_days' => $trainingWindowDays,
                    'seasonal_periods' => $seasonalPeriods
                ];

                $case['batch_index'] = count($batchRequests) - 1;
            } else {
                $case['predicted'] = forecastPredict(
                    $model,
                    $dates,
                    $values,
                    $origin,
                    $futureDates,
                    null,
                    $trainingWindowDays
                );
            }

            $validationCases[$periodIndex][] = $case;
        }
    }

    // Run all Holt-Winters forecasts in one Python process.
    if (
        in_array($model, ['holt_winters_7', 'holt_winters_365'], true) &&
        !empty($batchRequests)
    ) {
        $batchPredictions = forecastRunPythonBatch($batchRequests);

        foreach ($validationCases as $periodIndex => $cases) {
            foreach ($cases as $caseIndex => $case) {
                $batchIndex = $case['batch_index'];

                $validationCases[$periodIndex][$caseIndex]['predicted'] =
                    $batchPredictions[$batchIndex];
            }
        }
    }

    // Calculate validation metrics.
    $periodResults = [];
    $periodMaeTotal = 0.0;
    $totalAbsoluteError = 0.0;
    $totalActual = 0.0;
    $totalSignedError = 0.0;
    $allActual = [];
    $allPredicted = [];
    $dailyErrors = [];

    foreach ($periods as $periodIndex => $period) {
        $originErrors = [];
        $originActual = [];
        $originPredicted = [];

        foreach ($validationCases[$periodIndex] as $case) {
            $actual = $case['actual'];
            $predicted = $case['predicted'];

            $metrics = forecastMetrics($actual, $predicted);
// Forecasting model evaluation
// DEFENSE: 28 DAY - CUMULATIVE FORECAST ERROR
// First sum the 28 daily actual sales quantities.
// Then sum the 28 daily forecast quantities.
// Window error = abs(total forecast - total actual).
// Accumulate window errors across evaluation periods.
// This differs from summing individual daily absolute errors.
            $totalAbsoluteError += abs(
            array_sum($predicted) - array_sum($actual)
        );

        $totalActual += array_sum($actual);

        $totalSignedError +=
            array_sum($predicted) - array_sum($actual);

            $originErrors[] = $metrics['mae'];
            $originActual = array_merge($originActual, $actual);
            $originPredicted = array_merge($originPredicted, $predicted);

            if ($includeDailyErrors) {
                foreach ($case['actual'] as $dayIndex => $actualValue) {
                    $signedError = $predicted[$dayIndex] - $actualValue;

                    $dailyErrors[] = [
                        'date' => $dates[
                            forecastDateIndex($dates, $case['origin_date']) + $dayIndex
                        ],
                        'actual' => $actualValue,
                        'predicted' => round($predicted[$dayIndex], 3),
                        'absolute_error' => round(abs($signedError), 3),
                        'signed_error' => round($signedError, 3)
                    ];
                }
            }
        }

        if (empty($originErrors)) {
            throw new RuntimeException(
                'Each validation period must contain at least one origin.'
            );
        }

        $periodMae = array_sum($originErrors) / count($originErrors);
        $periodMetrics = forecastMetrics($originActual, $originPredicted);

        $periodResults[] = [
            'year' => substr($period['origins'][0], 0, 4),
            'month' => $period['month'],
            'origins' => $period['origins'],
            'mae' => $periodMae,
            'rmse' => $periodMetrics['rmse'],
            'mape_percent' => $periodMetrics['mape_percent'],
            'wape_percent' => $periodMetrics['wape_percent'],
            'days' => $periodMetrics['days'],
            'forecast_origins' => count($originErrors),
            'actual_total' => array_sum($originActual),
            'predicted_total' => array_sum($originPredicted)
        ];

        $periodMaeTotal += $periodMae;
        $allActual = array_merge($allActual, $originActual);
        $allPredicted = array_merge($allPredicted, $originPredicted);
    }

    if (empty($periodResults)) {
        throw new RuntimeException(
            'At least one validation period is required.'
        );
    }

    $overallMetrics = forecastMetrics($allActual, $allPredicted);
    $overallMetrics['mae'] = $periodMaeTotal / count($periodResults);

    $overallMetrics['actual_total'] = $totalActual;

    $overallMetrics['predicted_total'] =
        $totalActual + $totalSignedError;

    $overallMetrics['horizon_absolute_error'] =
        $totalAbsoluteError;
// Forecasting model evaluation
// DEFENSE: 28 DAY WAPE - PRIMARY SELECTION METRIC
// Formula: WAPE = 100 * sum(abs(F_28 - A_28)) / sum(A_28).
// F_28 = cumulative forecast in each 28-day window.
// A_28 = cumulative actual sales in each 28-day window.
// Lower WAPE means lower cumulative forecasting error.
// Supports inventory planning and replenishment decisions.
// This is the primary model selection criterion.
    $overallMetrics['horizon_wape_percent'] =
        $totalActual > 0
            ? 100 * $totalAbsoluteError / $totalActual
            : null;

// Forecasting model evaluation
// DEFENSE: FORECAST BIAS - MATHEMATICAL COMPUTATION
// Formula: Bias = 100 * sum(Forecast - Actual) / sum(Actual).
// Positive bias indicates aggregate overforecasting.
// Negative bias indicates aggregate underforecasting.
// Zero bias indicates no net directional error.
// Bias is not the percentage of overfitting.
// Positive and negative forecast errors may cancel out.
    $overallMetrics['bias_percent'] =
        $totalActual > 0
            ? 100 * $totalSignedError / $totalActual
            : null;

    $overallMetrics['periods'] = $periodResults;
    $overallMetrics['period_count'] = count($periodResults);

    if ($includeDailyErrors) {
        $overallMetrics['daily_errors'] = $dailyErrors;
    }

    return $overallMetrics;
}

// Forecasting model evaluation
// DEFENSE: MODEL SELECTION CRITERIA
// Selects the eligible candidate with the lowest
// 28-day cumulative validation WAPE.
// Daily MAE is used to break WAPE ties.
// Selected Ribeye model: Trend-Adjusted Annual Seasonal.
// Selected Wagyu model: Ridge-Regularized Linear Regression.
// Testing results are not used to choose the winning model.
function forecastSelectModel(array $candidates, bool $requireBaseline = true): string
{
    if ($requireBaseline && !isset($candidates['seasonal_naive_7']['selection'])) {
        throw new RuntimeException(
            'Seasonal Naive validation results are missing.'
        );
    }

    $winner = null;
    $bestWape = INF;
    $bestMae = INF;

    foreach ($candidates as $name => $results) {
        $selection = $results['selection'] ?? [];

        if (!array_key_exists('horizon_wape_percent', $selection)) {
            throw new RuntimeException(
                "Missing validation WAPE for model: {$name}"
            );
        }

        $wape = $selection['horizon_wape_percent'];
        $mae = $selection['mae'] ?? null;

        if ($wape === null && ($selection['actual_total'] ?? null) == 0) {
            $wape = 0.0;
        }

        if (
            !is_numeric($wape) ||
            !is_finite((float) $wape) ||
            !is_numeric($mae) ||
            !is_finite((float) $mae)
        ) {
            throw new RuntimeException(
                "Invalid validation metrics for model: {$name}"
            );
        }

        $wape = (float) $wape;
        $mae = (float) $mae;

        if (
            $winner === null ||
            $wape < $bestWape - 1.0e-9 ||
            (
                abs($wape - $bestWape) <= 1.0e-9 &&
                $mae < $bestMae - 1.0e-9
            )
        ) {
            $winner = $name;
            $bestWape = $wape;
            $bestMae = $mae;
        }
    }

    return $winner;
}


function forecastDateIndex(array $dates, string $targetDate): int
{
    $index = array_search($targetDate, $dates, true);

    if ($index === false) {
        throw new RuntimeException(
            "Required evaluation date is missing: {$targetDate}"
        );
    }

    return $index;
}

// Forecasting model evaluation
// DEFENSE: MONTHLY FORECAST EVALUATION ORIGINS
// Creates one historical forecast origin per month.
// Each origin starts on the first day of the month.
// Each evaluation forecasts the following 28 days.
// Provides 12 monthly evaluation windows per calendar year.
function forecastMonthlyPeriods(array $dates, int $year): array
{
    $periods = [];
    $count = count($dates);

    for ($month = 1; $month <= 12; $month++) {
        $originDate = sprintf('%04d-%02d-01', $year, $month);
        $origin = forecastDateIndex($dates, $originDate);

        if ($origin + STEAK_FORECAST_HORIZON > $count) {
            throw new RuntimeException(
                "Insufficient observations for the {$originDate} monthly evaluation."
            );
        }

        $periods[] = [
            'month' => DateTimeImmutable::createFromFormat(
                '!m',
                (string) $month
            )->format('F'),
            'origins' => [$originDate]
        ];
    }

    return $periods;
}

// Final 28-day forecasting computation
// DEFENSE: COMPLETE PREDICTIVE ANALYTICS PIPELINE
// 1. Prepare historical daily sales.
// 2. Establish validation and retrospective test periods.
// 3. Fit and evaluate nine forecasting model families.
// 4. Compare eligible historical training windows.
// 5. Select the lowest validation WAPE.
// 6. Refit models using available historical observations.
// 7. Generate the final 28-day forecast.
// 8. Save parameters and actual computation traces.
function buildSteakForecast(array $series): array
{
    $days = $series['days'];
    $dates = array_column($days, 'date');
    $values = array_column($days, 'quantity');
    $n = count($days);

    if ($n < STEAK_FORECAST_MIN_DAYS) {
        throw new RuntimeException(
            'Insufficient historical data for forecasting.'
        );
    }

// Final 28-day forecasting computation
// DEFENSE: CHRONOLOGICAL VALIDATION AND TESTING
// Latest complete calendar year = retrospective test year.
// Two preceding calendar years = validation years.
// Validation is used for model selection.
// Testing evaluates the already selected model.
// Historical order is preserved to prevent future data leakage.    
    // Latest complete calendar year for testing.
    $testYear = (int) forecastDate($dates[$n - 1])->format('Y');

    if (forecastDate($dates[$n - 1])->format('m-d') !== '12-31') {
        $testYear--;
    }

    // Two preceding years for model selection.
    $validationYear = $testYear - 2;

    // Monthly rolling-origin validation.
    $periods = array_merge(
        forecastMonthlyPeriods($dates, $validationYear),
        forecastMonthlyPeriods($dates, $validationYear + 1)
    );

    $testPeriods = forecastMonthlyPeriods($dates, $testYear);

    $validationOriginIndices = [];
    $validationEndIndices = [];

    foreach ($periods as $period) {
        foreach ($period['origins'] as $originDate) {
            $origin = forecastDateIndex($dates, $originDate);
            $validationOriginIndices[] = $origin;
            $validationEndIndices[] =
                $origin + STEAK_FORECAST_HORIZON - 1;
        }
    }

    $firstTestOrigin = forecastDateIndex(
        $dates,
        $testPeriods[0]['origins'][0]
    );

    if (max($validationEndIndices) >= $firstTestOrigin) {
        throw new RuntimeException(
            'Validation forecasts must finish before the final test year begins.'
        );
    }

    // Evaluate Seasonal Naive baseline.
    $candidates = [];

    $candidates['seasonal_naive_7'] = [
        'model' => 'seasonal_naive_7',
        'training_window_days' => null,
        'selection' => forecastEvaluatePeriods(
            'seasonal_naive_7',
            $dates,
            $values,
            $periods
        )
    ];


    foreach ([

// Final 28-day forecasting computation
// DEFENSE: MEAN AND ANNUAL SEASONAL TRAINING WINDOWS
// Recent Mean candidates: 28, 90, 180, 365 days.
// Annual Seasonal candidates: 90, 180, 365 days.
// Each eligible window is evaluated using validation WAPE.
        'recent_mean' => [28, 90, 180, 365],
        'annual_scaled' => [90, 180, 365]
    ] as $model => $windows) {

        foreach ($windows as $window) {
            $required = $window +
                ($model === 'annual_scaled' ? 365 : 0);

            if (min($validationOriginIndices) < $required) {
                continue;
            }

            $candidates[$model . '_' . $window . 'd'] = [
                'model' => $model,
                'training_window_days' => $window,
                'selection' => forecastEvaluatePeriods(
                    $model,
                    $dates,
                    $values,
                    $periods,
                    $window
                )
            ];
        }
    }



    // Check which Linear Regression windows have enough
    // training examples at every validation origin.
    $eligibleWindows = [];

    // Final 28-day forecasting computation
// DEFENSE: RIDGE REGRESSION - TRAINING WINDOW SELECTION
// Checks eligibility of 730-day and 1095-day windows.
// Candidates must have sufficient historical observations.
// Training window selection depends on validation performance.
// Wagyu's selected training window was 730 days.

    foreach ([730, 1095] as $windowDays) {
        $eligible = true;

        foreach ($periods as $period) {
            foreach ($period['origins'] as $originDate) {
                $origin = forecastDateIndex($dates, $originDate);
                $trainingStart = max(28, $origin - $windowDays);

                if ($origin < $windowDays || $origin - $trainingStart < 56) {
                    $eligible = false;
                    break 2;
                }
            }
        }

        if ($eligible) {
            $eligibleWindows[] = $windowDays;
        }
    }



    // Evaluate Linear Regression candidates.
    foreach ($eligibleWindows as $windowDays) {
        $candidateName = $windowDays === null
            ? 'linear_regression_available'
            : 'linear_regression_' . $windowDays . 'd';

        $candidates[$candidateName] = [
            'model' => 'linear_regression',
            'training_window_days' => $windowDays,
            'selection' => forecastEvaluatePeriods(
                'linear_regression',
                $dates,
                $values,
                $periods,
                $windowDays
            )
        ];
    }



    // Evaluate Croston, SBA, and TSB candidates.
    $intermittentModels = [
        'croston',
        'sba',
        'tsb'
    ];

    foreach ($intermittentModels as $intermittentModel) {
        foreach (STEAK_FORECAST_TRAINING_WINDOWS as $windowDays) {

            if (min($validationOriginIndices) < $windowDays) {
                continue;
            }
            $candidateName = $intermittentModel . '_' .
                ($windowDays === null
                    ? 'available'
                    : $windowDays . 'd');

            $candidates[$candidateName] = [
                'model' => $intermittentModel,
                'training_window_days' => $windowDays,
                'selection' => forecastEvaluatePeriods(
                    $intermittentModel,
                    $dates,
                    $values,
                    $periods,
                    $windowDays
                )
            ];
        }
    }


    // Evaluate weekly and annual Holt-Winters candidates.
    $holtWintersModels = [
        [
            'model' => 'holt_winters_7',
            'seasonal_periods' => 7,
            'name' => 'weekly'
        ],
        [
            'model' => 'holt_winters_365',
            'seasonal_periods' => 365,
            'name' => 'annual'
        ]
    ];

    foreach ($holtWintersModels as $hwModel) {
        foreach (
            $hwModel['seasonal_periods'] === 365
                ? [730, 1095]
                : [365, 730, 1095]
            as $windowDays
        ) {
            // Annual seasonality needs at least two full years.
            if (
                $hwModel['seasonal_periods'] === 365 &&
                $windowDays < 730
            ) {
                continue;
            }

            $eligible = true;

            foreach ($periods as $period) {
                foreach ($period['origins'] as $originDate) {
                    $origin = forecastDateIndex($dates, $originDate);

                    if ($origin < $windowDays) {
                        $eligible = false;
                        break 2;
                    }
                }
            }

            if (!$eligible) {
                continue;
            }

            $candidateName = 'holt_winters_' .
                $hwModel['name'] . '_' . $windowDays . 'd';

            $candidates[$candidateName] = [
                'model' => $hwModel['model'],
                'training_window_days' => $windowDays,
                'selection' => forecastEvaluatePeriods(
                    $hwModel['model'],
                    $dates,
                    $values,
                    $periods,
                    $windowDays
                )
            ];
        }
    }

    // Select the winning model and training window.

    // Final 28-day forecasting computation
// DEFENSE: FINAL WINNING MODEL SELECTION
// Chooses the model and training window with the lowest
// eligible 28-day total validation WAPE.
// The selected model is evaluated separately on test data.
// Test performance does not determine the winner.
    $winner = forecastSelectModel($candidates);

    $winnerModel = $candidates[$winner]['model'];
    $winnerWindow = $candidates[$winner]['training_window_days'];

    // Evaluate the selected model across all 12 monthly test periods.
    // Test results are reported, but never used for model selection.
    $candidates[$winner]['test'] = forecastEvaluatePeriods(
        $winnerModel,
        $dates,
        $values,
        $testPeriods,
        $winnerWindow,
        true
    );


        // Determine the final model's actual training start.
        $finalTrainingStartIndex = in_array(
            $winnerModel,
            [
                'recent_mean',
                'annual_scaled',
                'linear_regression',
                'holt_winters_7',
                'holt_winters_365',
                'croston',
                'sba',
                'tsb'
            ],
            true
        )
            ? max(0, $n - ($winnerWindow ?? $n))
            : 0;

        if ($winnerModel === 'annual_scaled') {
            $finalTrainingStartIndex = max(
                0,
                $n - 365 - $winnerWindow
            );
        }

        if ($winnerModel === 'seasonal_naive_7') {
            $finalTrainingStartIndex = max(0, $n - 7);
        }

// Final 28-day forecasting computation
// DEFENSE: 28 DAY - FORECAST HORIZON
// H = 28 future days, equivalent to four weeks.
// Starts one day after the latest historical observation.
// Generates consecutive dates for h = 1 through h = 28.
// Supports 7-day, 14-day, and 28-day replenishment planning.
// The horizon is a predefined practical planning parameter.
    // Generate the next 28 forecast dates.
    $futureDates = [];
    $last = forecastDate($dates[$n - 1]);

    for ($day = 1; $day <= STEAK_FORECAST_HORIZON; $day++) {
        $futureDates[] = $last
            ->modify('+' . $day . ' days')
            ->format('Y-m-d');
    }

    // Refit the best eligible window within every model family. The winning
    // model's very same predictions and fit feed the dashboard, not a second fit.
    $families = [];
    foreach ($candidates as $name => $candidate) {
        $families[$candidate['model']][$name] = $candidate;
    }
    $computations = [];
    foreach ($families as $model => $group) {
        $name = forecastSelectModel($group, false);
        $window = $group[$name]['training_window_days'];

// Final 28-day forecasting computation
// DEFENSE: FINAL MODEL FITTING
// Refits the best eligible configuration of each model family.
// Uses historical observations through the latest sales date.
// Generates actual fitted parameters for the final forecast.
// The winning model's forecast is used by the dashboard.
        $modelFit = forecastTrain($model, $dates, $values, $n, $window);
        $trace = [];
// Final 28-day forecasting computation
// DEFENSE: ACTUAL 28 DAY FORECAST COMPUTATION
// Executes the model-specific mathematical equation.
// Generates one expected sales quantity per future day.
// Captures actual parameters and numerical substitutions.
// This is the main computation used by Model Computations.
// These are calculated predictions, not hardcoded results.
        $modelPredictions = forecastPredict($model, $dates, $values, $n, $futureDates, $modelFit, $window, $trace);
        if (count($trace['daily'] ?? []) !== count($futureDates)) {
            throw new RuntimeException('Incomplete final computation trace for '.$model);
        }
        foreach ($futureDates as $i => $date) {
            $trace['daily'][$i]['day'] = $i + 1;
            $trace['daily'][$i]['date'] = $date;
            $trace['daily'][$i]['prediction_kg'] = (float)$modelPredictions[$i];
// Final 28-day forecasting computation
            // DEFENSE: FINAL FORECAST QUANTITY
// Saves daily predictions rounded to three decimal places.
// Raw numerical computations are preserved in the trace.
// The saved quantity is used for downstream inventory planning.
            $trace['daily'][$i]['saved_quantity_kg'] = round((float)$modelPredictions[$i], 3);
        }
        $startIndex = max(0, $n - ($window ?? $n));
        if ($model === 'seasonal_naive_7') $startIndex = max(0, $n-7);
        if ($model === 'annual_scaled') $startIndex = max(0, $n-365-$window);
// Final 28-day forecasting computation   
// DEFENSE: ACTUAL FITTED MATHEMATICAL EQUATION
// Inserts the computed or fitted numerical parameters
// into the corresponding model equation.
// Allows users to inspect the exact forecasting calculation.
// This equation describes the actual saved forecast run.   
        // Printable equation with numerical fitted parameters (daily inputs vary).
        $fp = $trace['fitted_parameters'] ?? [];
        if ($model === 'linear_regression') {
            $parts = [(string)$fp['coefficients'][0]];
            for ($j=1; $j<count($fp['coefficients']); $j++) {
                $parts[] = '(' . $fp['coefficients'][$j] . ' * x_standardized_' . $j . ')';
            }
            $trace['fitted_equation'] = 'y_hat(t) = max(0, '.implode(' + ', $parts).')';
        } elseif ($model === 'annual_scaled') {
            $trace['fitted_equation'] = $fp['k'] === null ? 'y_hat(t) = '.$fp['fallback_mean'] : 'y_hat(t) = max(0, '.$fp['k'].' * A_t); missing A_t fallback = '.$fp['fallback_mean'];
        } elseif (in_array($model, ['holt_winters_7','holt_winters_365'], true) && isset($fp['L'])) {
            $trace['fitted_equation'] = 'y_hat(t+h) = max(0, '.$fp['L'].' + h * '.$fp['B'].' + S_h)';
        } elseif ($model === 'seasonal_naive_7') {
            $trace['fitted_equation'] = $trace['formula'];
        } else {
            $trace['fitted_equation'] = 'y_hat = '.($trace['daily'][0]['substitution'] ?? '0');
        }
        $trace['candidate'] = $name;
        $trace['selected_for_dashboard'] = $name === $winner;
        $trace['training_window_days'] = $window;
        $trace['training_start'] = $dates[$startIndex];
        $trace['training_end'] = $dates[$n-1];
        $trace['validation_horizon_wape_percent'] = $group[$name]['selection']['horizon_wape_percent'];
        $trace['validation_mae'] = $group[$name]['selection']['mae'];

// Final 28-day forecasting computation
// DEFENSE: CUMULATIVE 28 DAY FORECAST COMPUTATION
// Formula: D_28 = sum(y_hat_t), for t = 1 through 28.
// Adds all 28 individual daily forecast quantities.
// Also records the sum of rounded saved daily predictions.
// The rounded and unrounded totals may differ slightly.
// Cumulative forecast demand supports inventory replenishment.
        $trace['total_prediction_kg'] = array_sum($modelPredictions);
        $trace['total_rounded_prediction_kg'] = array_sum(array_column($trace['daily'],'saved_quantity_kg'));
        $computations[$model] = $trace;
        if ($name === $winner) {
            $fit = $modelFit;
            $predictions = $modelPredictions;
        }
    }

    $forecast = [];

    foreach ($futureDates as $i => $date) {
        $forecast[] = [
            'date' => $date,
            'quantityKg' => round((float) $predictions[$i], 3)
        ];
    }

    return [
        'model' => $winnerModel,
        'trainingStart' => $dates[$finalTrainingStartIndex],
        'trainingEnd' => $dates[$n - 1],
        'forecastStart' => $futureDates[0],
        'forecastEnd' => $futureDates[count($futureDates) - 1],
        'validationStart' => $dates[min($validationOriginIndices)],
        'validationEnd' => $dates[max($validationEndIndices)],
        'metrics' => $candidates[$winner]['test'],
        'values' => $forecast,
        'parameters' => [
            'source_hash' => $series['source_hash'],
            'horizon_days' => STEAK_FORECAST_HORIZON,
            'selected_candidate' => $winner,
            'selected_training_window_days' => $winnerWindow,
            'validation_origin_rule' =>
                'first day of each calendar month; one non-overlapping 28-day forecast per month',
            'consecutive_days' => $n,
            'discarded_records' => $series['discarded_records'],
            'training_period' =>
                $dates[$finalTrainingStartIndex] . ' to ' . $dates[$n - 1],
            'validation_periods' => $periods,
            'selection_start' => $dates[min($validationOriginIndices)],
            'selection_end' => $dates[max($validationEndIndices)],
            'test_period' => $testYear . '-01-01 to ' . $testYear . '-12-28',
            'test_periods' => $testPeriods,
            'selection_rule' =>
                'lowest 28-day total validation WAPE; daily MAE breaks ties; seasonal baseline wins exact ties',
            'evaluation' =>
                '24 non-overlapping 28-day validation forecasts over two calendar years; 12 non-overlapping 28-day test forecasts in the latest complete year',
            'candidates' => $candidates,
            'feature_names' => forecastFeatureNames(),
            'regression_fit' => $fit,
            'computation_trace_version' => 1,
            'final_model_computations' => $computations,
            'regression_policy' =>
                'ridge-regularized multiple linear regression; fixed penalty 0.10 per observation; at least 730 days; recursive nonnegative forecasts',
            'holt_winters_policy' =>
                'additive trend and seasonality; estimated initialization for weekly, heuristic for annual',
            'horizon_wape_policy' =>
                'sum of absolute 28-day total errors divided by total actual demand across origins, times 100',
            'bias_policy' =>
                '100 times (total predicted minus total actual) divided by total actual; positive indicates overforecasting',
            'annual_scaled_policy' =>
            'Prior calendar-year same-date demand multiplied by the ratio of recent sales to sales 365 days earlier; fallback to recent mean when prior demand is zero or unavailable',
            'negative_predictions' => 'clipped to zero',
            'prediction_intervals' => 'not estimated',
            'mape_policy' =>
                'computed only on positive actual quantities; zero days remain in MAE/RMSE',
            'wape_policy' =>
                'sum of absolute errors divided by sum of actual quantities; useful when daily actuals include zeros',
            'quantity_unit' => 'packs (1 kg per pack)'
        ]
    ];
}