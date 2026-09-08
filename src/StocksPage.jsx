import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Line, Doughnut } from 'react-chartjs-2';
import { ChartPanel } from './ReportCharts';
import ReportToolbar from './ReportToolbar';
import { STOCK_RANGE, STOCK_PRODUCTS, loadStocksData, selectStocksData } from './data/stocksData';
import './report.css';
import './stocks.css';

function StockCard({ item }) {
  return <section className="report-panel stock-card" aria-label={`${item.label} stock`}><h2>{item.label}<br/>Total Available Stock</h2><p className="stock-value">{item.kg === null ? '—' : `${Math.round(item.kg).toLocaleString()} kg`}</p><p className="stock-comparison">{item.change === null ? (item.kg === null ? 'No stock snapshot in this date range.' : 'Previous seven-day comparison unavailable.') : <><span className={`stock-arrow ${item.change >= 0 ? 'up' : ''}`} aria-label={item.change < 0 ? 'Decrease' : 'Increase'}/>{Math.abs(item.change).toFixed(1)}% vs last 7 days</>}</p></section>;
}

function StockTotal({ cards }) {
  const available = cards.filter(item => item.kg !== null);
  const total = available.reduce((sum, item) => sum + item.kg, 0);
  return <ChartPanel title="Total Available Stock" className="stock-total"><div className="share-chart">{total ? <><div className="doughnut-wrap"><Doughnut data={{ labels: available.map(item => item.label), datasets: [{ data: available.map(item => item.kg), backgroundColor: available.map(item => item.color), borderWidth: 0, hoverOffset: 4 }] }} options={{ responsive: true, maintainAspectRatio: false, animation: false, cutout: '50%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: context => `${context.label}: ${context.raw.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg (${(context.raw / total * 100).toFixed(1)}%)` } } } }} role="img" aria-label="Total available stock by product"/><div className="doughnut-center"><strong>{Math.round(total).toLocaleString()}Kg</strong></div></div><ul className="share-legend">{available.map(item => <li key={item.id}><span style={{ background: item.color }}/>{item.label}</li>)}</ul></> : <p className="empty-chart">No stock snapshot in this date range.</p>}</div></ChartPanel>;
}

function InventoryChart({ rows, products }) {
  const dates = [...new Set(rows.map(row => row.date))].sort();
  return <section className="report-panel inventory-panel" aria-label="Monthly inventory levels"><div className="inventory-chart">{dates.length ? <Line data={{ labels: dates.map(date => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short' })), datasets: products.map(product => ({ label: product.label, data: dates.map(date => rows.find(row => row.date === date && row.product === product.id)?.kg ?? null), borderColor: product.color, backgroundColor: product.color, borderWidth: 1.5, tension: 0.3, pointRadius: 2, pointHoverRadius: 5 })) }} options={{ responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { labels: { usePointStyle: true, boxWidth: 9, boxHeight: 9, padding: 20 } }, tooltip: { callbacks: { label: context => `${context.dataset.label}: ${context.raw} kg` } } }, scales: { x: { grid: { display: false }, ticks: { maxRotation: 0 } }, y: { beginAtZero: true, suggestedMax: 200, ticks: { stepSize: 50 }, border: { display: false }, grid: { color: '#e4e4e4' } } } }} role="img" aria-label="Monthly inventory levels in kilograms"/> : <p className="empty-chart">No inventory records in this date range.</p>}</div></section>;
}

function RestockTable({ rows }) {
  return <section className="restock-panel" aria-labelledby="restock-title"><h2 id="restock-title">Previous Restock List</h2><div className="restock-scroll"><table><thead><tr>{['Date', 'Item', 'Kg', 'Notes'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{rows.length ? rows.map(row => <tr key={`${row.date}-${row.product}`}><td><time dateTime={row.date}>{new Date(`${row.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</time></td><td>{row.product === 'ribeye' ? 'Ribeye' : 'Wagyu'}</td><td>{row.kg}kg</td><td>{row.notes}</td></tr>) : <tr><td colSpan="4" className="restock-empty">No restocks in this date range.</td></tr>}</tbody></table></div></section>;
}

export default function StocksPage() {
  const { onLogout } = useOutletContext();
  const [data, setData] = useState(loadStocksData);
  const [product, setProduct] = useState('all');
  const [range, setRange] = useState(STOCK_RANGE);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const selected = selectStocksData(data, product, range);
  async function refresh() {
    setRefreshing(true); setNotice('Refreshing stocks…');
    await new Promise(resolve => setTimeout(resolve, 500));
    setData(loadStocksData()); setProduct('all'); setRange(STOCK_RANGE); setRefreshing(false); setNotice('Latest mock stock data restored.');
  }
  return <div className="weekly-report stocks-page"><ReportToolbar title="Stocks" products={STOCK_PRODUCTS} product={product} onProduct={setProduct} range={range} onRange={setRange} onRefresh={refresh} refreshing={refreshing} onLogout={onLogout}/>
    {(range.start !== STOCK_RANGE.start || range.end !== STOCK_RANGE.end) && <p className="range-summary">{range.start} – {range.end}</p>}<p className="report-status" role="status">{notice}</p>
    <div className="stocks-grid"><div className="stock-cards">{selected.cards.map(item => <StockCard key={item.id} item={item}/>)}</div><StockTotal cards={selected.cards}/><InventoryChart rows={selected.inventory} products={selected.products}/><RestockTable rows={selected.restocks}/></div>
  </div>;
}
