<?php
function steakAnalyticsReady(PDO $connection): bool
{
    try {
        $connection->query('SELECT calendar_date FROM dim_date LIMIT 0');
        $connection->query('SELECT sales_key FROM fact_sales LIMIT 0');
        return true;
    } catch (PDOException $failure) {
        if ($failure->getCode() === '42S02') {
            return false;
        }
        throw $failure;
    }
}

function ensureSteakDates(PDO $connection, array $dates): void
{
    $statement = $connection->prepare('INSERT IGNORE INTO dim_date (date_key,calendar_date,calendar_year,calendar_quarter,calendar_month,month_name,day_of_month,iso_weekday,day_name,iso_week,iso_week_year,is_weekend) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    foreach (array_unique($dates) as $value) {
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        if ($date === false || $date->format('Y-m-d') !== $value) {
            throw new RuntimeException('Invalid calendar date.');
        }
        $weekday = (int) $date->format('N');
        $statement->execute([(int) $date->format('Ymd'),$value,(int) $date->format('Y'),(int) ceil((int) $date->format('n') / 3),(int) $date->format('n'),$date->format('F'),(int) $date->format('j'),$weekday,$date->format('l'),(int) $date->format('W'),(int) $date->format('o'),$weekday >= 6 ? 1 : 0]);
    }
}
/**
 * Historical yearly and monthly product sales analytics.
 *
 * Uses observed daily sales only.
 * Missing quantities and revenue remain unknown.
 */
// DESCRIPTIVE ANALYTICS
// DEFENSE: DESCRIPTIVE ANALYTICS - HISTORICAL SALES
// Aggregates recorded sales by product, month, and year.
// Total quantity = sum of observed sales quantities.
// Total revenue = sum of recorded revenue values.
// Counts observed sales dates to determine completeness.
// Missing observations are excluded rather than assumed zero.
function steakHistoricalSales(PDO $connection, int $hubId): array
{
    $statement = $connection->prepare("
        SELECT
            product_id,
            YEAR(sale_date) AS sales_year,
            MONTH(sale_date) AS sales_month,

            COUNT(DISTINCT sale_date) AS observed_days,

            SUM(quantity) AS total_quantity,

            SUM(revenue) AS total_revenue,

            SUM(
                CASE WHEN revenue IS NULL
                THEN 1 ELSE 0 END
            ) AS missing_revenue_records,

            SUM(
                CASE WHEN revenue_basis = 'estimated'
                THEN 1 ELSE 0 END
            ) AS estimated_revenue_records

        FROM daily_sales

        WHERE hub_id = ?
          AND data_status = 'observed'
          AND quantity IS NOT NULL

        GROUP BY
            product_id,
            YEAR(sale_date),
            MONTH(sale_date)

        ORDER BY
            sales_year,
            sales_month,
            product_id
    ");

    $statement->execute([$hubId]);

    $monthly = [];
    $yearly = [];

    while ($row = $statement->fetch(PDO::FETCH_ASSOC)) {

        $productId = (int) $row['product_id'];
        $year = (int) $row['sales_year'];
        $month = (int) $row['sales_month'];

        $observedDays = (int) $row['observed_days'];

        $expectedDays = (int) (
            new DateTimeImmutable(
                sprintf('%04d-%02d-01', $year, $month)
            )
        )->format('t');

        $quantity = (float) $row['total_quantity'];

        $revenue = $row['total_revenue'] === null
            ? null
            : (float) $row['total_revenue'];

        $missingRevenue =
            (int) $row['missing_revenue_records'];

        $estimatedRevenue =
            (int) $row['estimated_revenue_records'];

        $monthly[] = [
            'productId' => $productId,
            'year' => $year,
            'month' => $month,
            'quantity' => round($quantity, 3),
            'revenue' => $revenue === null
                ? null
                : round($revenue, 2),
            'observedDays' => $observedDays,
            'expectedDays' => $expectedDays,
            'complete' => $observedDays === $expectedDays,
            'missingRevenueRecords' => $missingRevenue,
            'estimatedRevenueRecords' => $estimatedRevenue,
        ];

        $key = $year . '-' . $productId;

        if (!isset($yearly[$key])) {

            $yearDate = new DateTimeImmutable(
                sprintf('%04d-01-01', $year)
            );

            $yearly[$key] = [
                'productId' => $productId,
                'year' => $year,
                'quantity' => 0,
                'revenue' => null,
                'observedDays' => 0,
                'expectedDays' =>
                    $yearDate->format('L') === '1'
                        ? 366
                        : 365,
                'missingRevenueRecords' => 0,
                'estimatedRevenueRecords' => 0,
                'complete' => false,
            ];
        }
// Descriptive Analysis
// DEFENSE: ANNUAL SALES QUANTITY COMPUTATION
// Formula: Annual sales = sum of monthly sales quantities.
// Adds monthly sales quantities into each product's annual total.
// Used for yearly sales comparison and historical trend analysis.
        $yearly[$key]['quantity'] += $quantity;

        if ($revenue !== null) {
// Descriptive Analysis
// DEFENSE: ANNUAL REVENUE COMPUTATION
// Formula: Annual revenue = sum of monthly revenue.
// Aggregates available monthly revenue values.
// Revenue is distinct from the physical sales quantity.
            $yearly[$key]['revenue'] =
                ($yearly[$key]['revenue'] ?? 0)
                + $revenue;
        }

        $yearly[$key]['observedDays'] += $observedDays;

        $yearly[$key]['missingRevenueRecords'] +=
            $missingRevenue;

        $yearly[$key]['estimatedRevenueRecords'] +=
            $estimatedRevenue;
    }

    foreach ($yearly as &$row) {
        $row['quantity'] = round($row['quantity'], 3);

        if ($row['revenue'] !== null) {
            $row['revenue'] = round($row['revenue'], 2);
        }
// Descriptive Analysis
// DEFENSE: ANNUAL SALES DATA COMPLETENESS
// A year is complete when observed days equal expected days.
// Expected days = 365 for a regular year.
// Expected days = 366 for a leap year.
// Complete years are required for reliable annual comparisons.
        $row['complete'] =
            $row['observedDays'] === $row['expectedDays'];
    }

    unset($row);

    return [
        'yearly' => array_values($yearly),
        'monthly' => $monthly,
    ];
}