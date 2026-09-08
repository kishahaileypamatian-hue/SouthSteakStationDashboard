import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, ArcElement, Tooltip, Legend } from 'chart.js';
import { Line, Doughnut } from 'react-chartjs-2';
import { dateLabel } from './data/dashboardData';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, ArcElement, Tooltip, Legend);
const lineOptions = {
  responsive: true, maintainAspectRatio: false, animation: false,
  interaction: { mode: 'index', intersect: false },
  plugins: { legend: { labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 18, color: '#333', font: { family: 'Arial', size: 12 } } } },
  scales: {
    x: { grid: { display: false }, ticks: { color: '#444', maxRotation: 0, autoSkip: true } },
    y: { beginAtZero: true, suggestedMax: 2500, border: { display: false }, grid: { color: '#e4e4e4' }, ticks: { stepSize: 500, color: '#444' } },
  },
};
const dataset = (label, color, data) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 6, tension: 0.3 });

export function ChartPanel({ title, indicator, children, className = '' }) {
  return <section className={`report-panel ${className}`} aria-label={title}><div className="chart-heading"><h2>{title}</h2>{indicator && <span className="forecast-badge">7-DAY FORECAST</span>}</div>{children}</section>;
}

export function DemandChart({ rows }) {
  const options = { ...lineOptions, scales: { ...lineOptions.scales, x: { ...lineOptions.scales.x, title: { display: true, text: 'DATE', color: '#333' } }, y: { ...lineOptions.scales.y, title: { display: true, text: 'KILOGRAMS', color: '#333' } } } };
  return <ChartPanel title="Actual vs Forecasted Demand" indicator className="demand-panel"><div className="line-chart">{rows.length ? <Line options={options} data={{ labels: rows.map(row => dateLabel(row.date)), datasets: [dataset('Actual Demand', '#f62e36', rows.map(row => row.actual)), dataset('Forecasted Demand', '#ad85ff', rows.map(row => row.forecast))] }} role="img" aria-label="Actual demand in red and forecasted demand in purple, in kilograms"/> : <EmptyChart/>}</div></ChartPanel>;
}

export function SalesChart({ rows }) {
  return <ChartPanel title="Sales Trend & Seasonality"><div className="line-chart sales-chart">{rows.length ? <Line options={lineOptions} data={{ labels: rows.map(row => dateLabel(row.date)), datasets: [dataset('Sales (₱)', '#477cff', rows.map(row => row.sales))] }} role="img" aria-label="Sales trend in Philippine pesos"/> : <EmptyChart/>}</div></ChartPanel>;
}

export function ShareChart({ shares }) {
  const total = shares.reduce((sum, product) => sum + product.value, 0);
  const formatted = total >= 1000 ? `₱ ${(total / 1000).toFixed(1)}K` : `₱ ${total.toFixed(0)}`;
  return <ChartPanel title="Sales Share by Product"><div className="share-chart">{total ? <>
    <div className="doughnut-wrap"><Doughnut data={{ labels: shares.map(product => product.label), datasets: [{ data: shares.map(product => product.value), backgroundColor: shares.map(product => product.color), borderWidth: 0, hoverOffset: 5 }] }} options={{ responsive: true, maintainAspectRatio: false, animation: false, cutout: '50%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: context => `${context.label}: ₱${context.raw.toLocaleString('en-PH', { maximumFractionDigits: 2 })} (${(context.raw / total * 100).toFixed(1)}%)` } } } }} role="img" aria-label={`Sales share, total ${formatted}`}/><div className="doughnut-center"><strong>{formatted}</strong><span>Total Sales</span></div></div>
    <ul className="share-legend">{shares.map(product => <li key={product.id}><span style={{ background: product.color }}/><div>{product.label}<small>{(product.value / total * 100).toFixed(1)}%</small></div></li>)}</ul>
  </> : <EmptyChart/>}</div></ChartPanel>;
}

function EmptyChart() { return <p className="empty-chart">No data for this date range.</p>; }
