export const PRODUCTS = [
  { id: 'ribeye', label: 'Ribeye', color: '#ff3b35', share: 0.6875 },
  { id: 'wagyu', label: 'Wagyu Cubes', color: '#ffaa7f', share: 0.3125 },
];
export const DEFAULT_RANGE = { start: '2026-04-20', end: '2026-06-01' };
const actual = [1400, 1080, 1500, 1400, 1830, 1720, 1580, 1950];
const forecast = [1950, 1980, 2040, 2140, 2270, 2140, 2400];
const weeks = ['2026-04-20', '2026-04-27', '2026-05-04', '2026-05-11', '2026-05-18', '2026-05-25', '2026-06-01'];
const sales = [1000, 950, 2300, 1800, 2100, 1500, 1850];

// Replace this loader with a backend request later. Each record has a product and date.
export function loadDashboardData() {
  return PRODUCTS.flatMap(product => {
    const demand = Array.from({ length: 14 }, (_, index) => ({
      product: product.id, date: `2026-05-${String(index + 6).padStart(2, '0')}`,
      actual: index < 8 ? actual[index] * product.share : null,
      forecast: index >= 7 ? forecast[index - 7] * product.share : null,
    }));
    const trend = weeks.map((date, index) => ({ product: product.id, date, sales: sales[index] * product.share, revenue: 15500 * product.share / weeks.length }));
    return [{ product: product.id, demand, trend }];
  });
}

export function selectDashboardData(data, productId, range) {
  const selected = data.filter(row => productId === 'all' || row.product === productId);
  const inRange = row => row.date >= range.start && row.date <= range.end;
  function aggregate(records, keys) {
    const grouped = new Map();
    records.filter(inRange).forEach(row => {
      if (!grouped.has(row.date)) grouped.set(row.date, { date: row.date, ...Object.fromEntries(keys.map(key => [key, null])) });
      const target = grouped.get(row.date);
      keys.forEach(key => { if (row[key] !== null) target[key] = (target[key] ?? 0) + row[key]; });
    });
    return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  return {
    demand: aggregate(selected.flatMap(row => row.demand), ['actual', 'forecast']),
    trend: aggregate(selected.flatMap(row => row.trend), ['sales']),
    shares: PRODUCTS.filter(product => productId === 'all' || product.id === productId).map(product => ({
      ...product, value: selected.filter(row => row.product === product.id).flatMap(row => row.trend).filter(inRange).reduce((sum, row) => sum + row.revenue, 0),
    })),
  };
}

export const dateLabel = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
