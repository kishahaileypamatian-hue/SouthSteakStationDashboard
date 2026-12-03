<?php
function inventoryDate(string $value): DateTimeImmutable
{
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('Asia/Manila'));
    if (!$date || $date->format('Y-m-d') !== $value) {
        throw new InvalidArgumentException('Choose a valid date.');
    }
    return $date;
}

function inventoryGrams($value, bool $allowZero = true): int
{
    if (!is_string($value) || !preg_match('/^\d{1,8}(?:\.\d{1,3})?$/D', $value)) {
        throw new InvalidArgumentException('Enter kilograms with up to three decimal places.');
    }
    $parts = explode('.', $value);
    $grams = (int) $parts[0] * 1000 + (int) str_pad($parts[1] ?? '', 3, '0');
    if (!$allowZero && $grams === 0) {
        throw new InvalidArgumentException('Enter a quantity greater than zero.');
    }
    return $grams;
}

// Available inventory mathematical model
// DEFENSE: AVAILABLE INVENTORY - MATHEMATICAL MODEL
// Formula: Closing inventory = physical stock count
// + restocks - spoilage +/- adjustments - recorded sales.
//
// Uses the latest verified physical stock count.
// Accounts for inventory movements and actual sales.
// Missing sales records are not automatically treated as zero.
// Available inventory becomes an input to prescriptive analytics.
function inventoryBalance(array $counts, array $movements, array $sales, string $asOf): array
{
    $latest = null;
    foreach ($counts as $count) {
        if ($count['snapshot_date'] <= $asOf && in_array($count['count_timing'] ?? '', ['before_opening','after_closing'], true) && (!$latest || $count['snapshot_date'] > $latest['snapshot_date'])) {
            $latest = $count;
        }
    }
    if (!$latest) {
        return ['kg' => null, 'knownBalanceKg' => null, 'complete' => false, 'missingDays' => 0, 'firstMissingDate' => null, 'count' => null, 'reason' => 'Record a verified physical stock count first.'];
    }
    $start = inventoryDate($latest['snapshot_date']);
    if ($latest['count_timing'] === 'after_closing') {
        $start = $start->modify('+1 day');
    }
    $startDate = $start->format('Y-m-d');

// Initial physical stock quantity
// DEFENSE: INITIAL INVENTORY BALANCE
// Starts with the latest verified physical inventory count.
// Converts the recorded stock quantity from kg to grams.
// This is the starting value for inventory reconciliation.
    $grams = (int) round((float) $latest['quantity_on_hand'] * 1000);
    foreach ($movements as $movement) {
        $date = substr($movement['movement_at'], 0, 10);
        if ($date >= $startDate && $date <= $asOf && in_array($movement['movement_type'], ['restock','spoilage','adjustment'], true)) {
// Inventory movement computation
// DEFENSE: INVENTORY MOVEMENT COMPUTATION
// Updated stock = previous stock + signed inventory movement.
// Restocking increases available inventory.
// Spoilage decreases available inventory when recorded as negative.
// Adjustments may increase or decrease available inventory.
// Movement quantities are converted to grams.
            $grams += (int) round((float) $movement['quantity_change'] * 1000);
        }
    }
    $byDate = [];
    foreach ($sales as $sale) {
        $byDate[$sale['sale_date']] = $sale;
    }
    $missing = 0;
    $firstMissing = null;
    for ($date = $start; $date->format('Y-m-d') <= $asOf; $date = $date->modify('+1 day')) {
        $key = $date->format('Y-m-d');
        $sale = $byDate[$key] ?? null;
        if (!$sale || $sale['data_status'] !== 'observed' || $sale['quantity'] === null) {
            $missing++;
            $firstMissing = $firstMissing ?? $key;
        } else {
// Sales deduction computation
// DEFENSE: INVENTORY SALES DEDUCTION
// Remaining stock = existing stock - actual sales quantity.
// Every observed daily sale reduces available inventory.
// Zero recorded sales do not change the inventory balance.
// Missing sales records are tracked separately.
            $grams -= (int) round((float) $sale['quantity'] * 1000);
        }
    }
// Final closing inventory
// DEFENSE: FINAL AVAILABLE CLOSING INVENTORY
// Inventory balance is considered complete only when
// all required daily sales observations are available.
// Final kilograms = calculated grams / 1000.
// Unknown inventory prevents unreliable replenishment advice.
    $complete = $missing === 0;
    $reason = $missing ? "$missing day(s) of sales are missing, starting $firstMissing. Import actual sales, including zero-sale days, or record a new physical count." : ($grams < 0 ? 'Stock is negative. Verify restocks, losses and sales or record a new physical count.' : 'Calculated from the latest verified count and recorded transactions.');
    return ['kg' => $complete ? $grams / 1000 : null, 'knownBalanceKg' => $grams / 1000, 'complete' => $complete, 'missingDays' => $missing, 'firstMissingDate' => $firstMissing, 'count' => ['id' => (int) $latest['id'], 'date' => $latest['snapshot_date'], 'timing' => $latest['count_timing'], 'kg' => (float) $latest['quantity_on_hand']], 'reason' => $reason];
}
