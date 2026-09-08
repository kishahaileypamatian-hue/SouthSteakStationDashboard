export const RECOMMENDATION_PRODUCTS = [{ id: 'wagyu', label: 'Wagyu Cubes' }, { id: 'ribeye', label: 'Ribeye' }];
export const RECOMMENDATION_RANGE = { start: '2026-09-01', end: '2026-09-30' };
export const STOCK_THRESHOLDS = { wagyu: 250, ribeye: 200 };

// Monthly mock planning snapshots. Reference stock is the baseline for "actual stock" percentages.
export function loadRecommendationData() {
  return [
    { date: '2026-08-01', product: 'wagyu', available: 800, referenceStock: 800, forecast: 600 },
    { date: '2026-08-01', product: 'ribeye', available: 350, referenceStock: 500, forecast: 1000 },
    { date: '2026-09-01', product: 'wagyu', available: 271, referenceStock: 271 / 0.6, forecast: 694 },
    { date: '2026-09-01', product: 'ribeye', available: 151, referenceStock: 151 / 0.9, forecast: 1545 },
  ];
}

export function inventoryStatus(available, minimum, warningMultiplier = 1.2) {
  if (available < minimum) return { label: 'Low Stock', tone: 'low' };
  return { label: 'In Stock', tone: available < minimum * warningMultiplier ? 'warning' : 'sufficient' };
}

export function replenishmentQuantity(forecast, available) {
  return Math.max(0, forecast - available);
}

// Use the latest planning snapshot within the inclusive date range, not a sum of stock balances.
export function selectRecommendations(data, product, range, thresholds = STOCK_THRESHOLDS) {
  const dates = data.filter(row => row.date >= range.start && row.date <= range.end).map(row => row.date).sort();
  const date = dates.at(-1);
  const selected = data.filter(row => row.date === date && (product === 'all' || row.product === product));
  const totalForecast = selected.reduce((sum, row) => sum + row.forecast, 0);
  return { date, totalForecast, products: selected.map(row => ({
    ...row, label: RECOMMENDATION_PRODUCTS.find(item => item.id === row.product).label,
    percentage: row.referenceStock > 0 ? row.available / row.referenceStock * 100 : 0,
    suggestedPercentage: totalForecast > 0 ? row.forecast / totalForecast * 100 : 0,
    direction: row.forecast > row.available ? 'increase' : row.forecast < row.available ? 'decrease' : 'steady',
    status: inventoryStatus(row.available, thresholds[row.product]),
    replenishment: replenishmentQuantity(row.forecast, row.available),
  })) };
}
