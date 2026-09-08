export const STOCK_RANGE = { start: '2025-10-01', end: '2026-07-31' };
export const STOCK_PRODUCTS = [
  { id: 'ribeye', label: 'Ribeye', color: '#f62e36' },
  { id: 'wagyu', label: 'Wagyu Cubes', color: '#ffaa7f' },
];

export function loadStocksData() {
  return {
    snapshots: [
      { product: 'ribeye', date: '2026-07-24', kg: 760 / 0.963 },
      { product: 'wagyu', date: '2026-07-24', kg: 850 / 0.913 },
      { product: 'ribeye', date: '2026-07-31', kg: 760 },
      { product: 'wagyu', date: '2026-07-31', kg: 850 },
    ],
    inventory: STOCK_PRODUCTS.flatMap(product => (product.id === 'ribeye' ? [100, 88, 38, 58, 32, 50, 20] : [150, 103, 20, 70, 50, 50, 48]).map((kg, index) => ({ product: product.id, date: `2026-${String(index + 1).padStart(2, '0')}-01`, kg }))),
    restocks: [
      { date: '2025-10-30', product: 'ribeye', kg: 10, notes: '' },
      { date: '2025-12-10', product: 'wagyu', kg: 5, notes: '' },
      { date: '2026-01-14', product: 'ribeye', kg: 7, notes: '' },
      { date: '2026-03-12', product: 'ribeye', kg: 2, notes: '' },
      { date: '2026-06-03', product: 'wagyu', kg: 5, notes: '' },
      { date: '2026-07-15', product: 'wagyu', kg: 3, notes: '' },
    ],
  };
}

export function selectStocksData(data, product, range) {
  const products = STOCK_PRODUCTS.filter(item => product === 'all' || item.id === product);
  const included = row => (product === 'all' || row.product === product) && row.date >= range.start && row.date <= range.end;
  const cards = products.map(item => {
    const latest = data.snapshots.filter(row => row.product === item.id && included(row)).sort((a, b) => b.date.localeCompare(a.date))[0];
    const previousDate = latest ? new Date(`${latest.date}T12:00:00Z`) : null;
    previousDate?.setUTCDate(previousDate.getUTCDate() - 7);
    const previous = latest && data.snapshots.find(row => row.product === item.id && row.date === previousDate.toISOString().slice(0, 10));
    return { ...item, kg: latest?.kg ?? null, change: previous?.kg ? (latest.kg - previous.kg) / previous.kg * 100 : null };
  });
  return { products, cards, inventory: data.inventory.filter(included), restocks: data.restocks.filter(included) };
}
