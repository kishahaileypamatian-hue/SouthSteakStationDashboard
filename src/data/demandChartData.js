const line = (label, color, data, forecast = false) => ({
  label, data, borderColor: color, backgroundColor: color,
  borderWidth: 2.5, pointRadius: 2, pointHoverRadius: 6, tension: 0.2,
  borderDash: forecast ? [7, 5] : [], spanGaps: false,
});

export function demandChartData(rows, series = []) {
  if (!series.length) {
    return [line('Actual Demand', '#f62e36', rows.map(row => row.actual)),
      ...(rows.some(row => row.forecast !== null && row.forecast !== undefined)
        ? [line('Forecasted Demand', '#6941c6', rows.map(row => row.forecast), true)] : [])];
  }
  return series.flatMap(product => {
    const values = new Map(product.values.map(value => [value.date, value]));
    const color = product.id === 'wagyu' ? '#6941c6' : product.color || '#f62e36';
    return [
      line(`${product.label} · Actual`, color, rows.map(row => values.get(row.date)?.actual ?? null)),
      line(`${product.label} · Forecast`, color, rows.map(row => values.get(row.date)?.forecast ?? null), true),
    ];
  });
}
