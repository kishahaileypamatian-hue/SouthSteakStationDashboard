import { useEffect, useRef, useState } from 'react';
import { Line, Doughnut } from 'react-chartjs-2';
import ReportToolbar from './ReportToolbar';
import SectionNavigation from './SectionNavigation';
import { STOCK_PRODUCTS, loadLatestStocksData, recordInventory } from './data/stocksData';
import './report.css';
import './stocks.css';
import './inventory-entry.css';
import InterpretationGuide from './InterpretationGuide';
import ProductInformation from './ProductInformation';
import PrintableInventoryReport from './PrintableInventoryReport';

const kg = value => Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 });
const timingLabel = value => value === 'before_opening' ? 'Before opening' : 'After closing';
const typeLabel = value => ({ restock: 'Restock', spoilage: 'Spoilage / loss', adjustment: 'Correction', opening: 'Legacy opening', sale: 'Sales ledger' }[value] || value);

function StockCard({ item }) {
  return <section className="report-panel stock-card"><h2>{item.label}<br/>Stock as of closing</h2><p className="stock-value">{item.kg === null ? '—' : `${kg(item.kg)} kg`}</p><p className="stock-comparison">{item.reason}</p>{item.count && <p className="stock-count-reference">Physical count: {kg(item.count.kg)} kg · {item.count.date} · {timingLabel(item.count.timing)}</p>}{!item.complete && item.knownBalanceKg !== null && <p className="stock-count-reference">Known transactions only: {kg(item.knownBalanceKg)} kg. This is incomplete.</p>}</section>;
}


const stockInterpretations = {
  'Total Available Stock': {
    description:
      'Displays the combined available inventory of the selected products in kilograms. Each segment represents the contribution of a product to total available stock.',
    purpose:
      'Monitor inventory distribution and identify products that may require replenishment.'
  },

  'Closing Stock Balance': {
    description:
      'Displays calculated closing inventory based on verified physical counts, recorded sales, restocks, losses, and stock adjustments. Missing balances indicate unavailable or incomplete inventory records rather than zero stock.',
    purpose:
      'Monitor changes in available inventory and identify periods of potential stock shortages.'
  }
};

function StockChartPanel({
  id,
  title,
  className,
  children
}) {
  const interpretation = stockInterpretations[title];

  return (
    <section
      id={id}
      className={`report-panel ${className} quick-link-section`}
      aria-label={title}
    >
      <div className="chart-heading">
        <h2>{title}</h2>
      </div>

      {children}

      {interpretation && (
        <InterpretationGuide
          title="How to interpret this visualization"
          purpose={interpretation.purpose}
        >
          <p>{interpretation.description}</p>
        </InterpretationGuide>
      )}
    </section>
  );
}


function StockTotal({ cards }) {
  const reliable = cards.length > 0 && cards.every(item => item.complete && item.kg >= 0);
  const total = reliable ? cards.reduce((sum, item) => sum + item.kg, 0) : null;
  return <StockChartPanel id="total-stock" title="Total Available Stock" className="stock-total"><div className="share-chart">{total > 0 ? <><div className="doughnut-wrap"><Doughnut data={{ labels: cards.map(item => item.label), datasets: [{ data: cards.map(item => item.kg), backgroundColor: cards.map(item => item.color), borderWidth: 0 }] }} options={{ responsive: true, maintainAspectRatio: false, animation: false, cutout: '50%', plugins: { legend: { display: false } } }} role="img" aria-label="Available stock by product"/><div className="doughnut-center"><strong>{kg(total)} kg</strong></div></div><ul className="share-legend">{cards.map(item => <li key={item.id}><span style={{ background: item.color }}/>{item.label}</li>)}</ul></> : <p className="empty-chart">{total === 0 ? '0 kg available.' : 'Total unavailable until all selected products have verified, complete stock records.'}</p>}</div></StockChartPanel>;
}

function InventoryChart({ rows, products }) {
  const dates = [...new Set(rows.map(row => row.date))].sort();
  const hasValues = rows.some(row => row.kg !== null);
  return <StockChartPanel id="closing-stock" title="Closing Stock Balance" className="inventory-panel"><div className="inventory-chart">{hasValues ? <Line data={{ labels: dates, datasets: products.map(product => ({ label: product.label, data: dates.map(date => rows.find(row => row.date === date && row.product === product.id)?.kg ?? null), borderColor: product.color, backgroundColor: product.color, borderWidth: 1.5, tension: 0, pointRadius: 2, spanGaps: false })) }} options={{ responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { labels: { usePointStyle: true } }, tooltip: { callbacks: { label: context => `${context.dataset.label}: ${kg(context.raw)} kg` } } }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 7 } }, y: { title: { display: true, text: 'kg' } } } }} role="img" aria-label="Verified closing stock balances in kilograms"/> : <p className="empty-chart">No complete stock balances in this date range.</p>}</div></StockChartPanel>;
}

function EntryForm({ products, today, onSaved }) {
  const [action, setAction] = useState('count');
  const [values, setValues] = useState({ product: products[0]?.id || 'ribeye', date: today, quantity: '', timing: 'after_closing', direction: 'decrease', notes: '', verified: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const requestId = useRef(null);
  const saving = useRef(false);
  function change(key, value) { setValues(previous => ({ ...previous, [key]: value })); }
  async function submit(event) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    requestId.current ||= crypto.randomUUID();
    try {
      const result = await recordInventory({ ...values, action, requestId: requestId.current });
      requestId.current = null;
      setMessage(result.message);
      setValues(previous => ({ ...previous, quantity: '', notes: '', verified: false }));
      onSaved(result.message);
    } catch (failure) {
      setMessage(failure.message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return <section
  id="record-inventory"
  className="report-panel inventory-entry quick-link-section"
><h2>Record Inventory</h2><p className="inventory-hint">Start with a physical count of the kilograms currently on hand. Historical opening stock is optional and must never be guessed.</p><form onSubmit={submit}><fieldset disabled={busy}><label>Entry type<select value={action} onChange={event => setAction(event.target.value)}><option value="count">Physical stock count</option><option value="restock">Restock received</option><option value="spoilage">Spoilage / loss</option><option value="adjustment">Stock correction</option></select></label><label>Product<select value={values.product} onChange={event => change('product', event.target.value)}>{products.map(product => <option key={product.id} value={product.id}>{product.label}</option>)}</select></label><label>{action === 'count' ? 'Actual count date' : 'Transaction date'}<input type="date" min="2021-01-01" max={today} required value={values.date} onChange={event => change('date', event.target.value)}/></label><label>Quantity in kg<input type="number" min={action === 'count' ? '0' : '0.001'} max="99999999.999" step="0.001" required value={values.quantity} onChange={event => change('quantity', event.target.value)}/></label>{action === 'count' && <label>When was the count taken?<select value={values.timing} onChange={event => change('timing', event.target.value)}><option value="after_closing">After closing</option><option value="before_opening">Before opening</option></select></label>}{action === 'adjustment' && <label>Correction direction<select value={values.direction} onChange={event => change('direction', event.target.value)}><option value="decrease">Decrease stock</option><option value="increase">Increase stock</option></select></label>}<label className="inventory-wide">{['spoilage','adjustment'].includes(action) ? 'Reason (required)' : 'Notes'}<textarea maxLength={500} required={['spoilage','adjustment'].includes(action)} value={values.notes} onChange={event => change('notes', event.target.value)}/></label>{action === 'count' && <><p className="inventory-hint inventory-wide">A before-opening count includes this date’s sales and transactions. An after-closing count already includes them. Select after closing only once all sales and stock movements for that day are finished. A new count replaces the calculation baseline; it is not a restock.</p><label className="inventory-check inventory-wide"><input type="checkbox" required checked={values.verified} onChange={event => change('verified', event.target.checked)}/>I confirm this quantity was physically counted on the selected date and timing.</label></>}<button type="submit">{busy ? 'Saving…' : 'Save Entry'}</button></fieldset><p role="status">{message}</p></form></section>;
}

function History({ movements, counts }) {
  return <section
  id="stock-records"
  className="report-panel inventory-history quick-link-section"
><h2>Stock Records in Selected Range</h2><div className="inventory-table"><table><thead><tr><th>Date</th><th>Product</th><th>Entry</th><th>kg</th><th>Notes</th></tr></thead><tbody>{counts.map(row => <tr key={`count-${row.id}`}><td>{row.date}</td><td>{row.label}</td><td>Physical count · {timingLabel(row.timing)}</td><td>{kg(row.kg)}</td><td>{row.notes || '—'}</td></tr>)}{movements.map(row => <tr key={`movement-${row.id}`}><td>{row.date}</td><td>{row.label}</td><td>{typeLabel(row.type)}</td><td>{row.kg > 0 ? '+' : ''}{kg(row.kg)}</td><td>{row.notes || '—'}</td></tr>)}{!counts.length && !movements.length && <tr><td colSpan="5">No stock entries in this date range.</td></tr>}</tbody></table></div><p className="inventory-hint">Sales are deducted directly from the daily sales records once. Sales ledger entries are not deducted again. Transactions on a physical count’s date are handled by the chosen count timing.</p></section>;
}

const STOCK_SECTIONS = [
  { id: 'stock-overview', label: 'Stock Overview' },
  { id: 'total-stock', label: 'Total Available Stock' },
  { id: 'closing-stock', label: 'Closing Stock Balance' },
  { id: 'product-information', label: 'Product Information' },
  { id: 'record-inventory', label: 'Record Inventory', ownerOnly: true },
  { id: 'stock-records', label: 'Stock Records' },
];

const STAFF_STOCK_SECTIONS = STOCK_SECTIONS.filter(section => !section.ownerOnly);

export default function StocksPage() {
  const [data, setData] = useState(null);
  const [product, setProduct] = useState('all');
  const [range, setRange] = useState(null);
  const [revision, setRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true);
    setError('');
    setData(null);
    loadLatestStocksData(range, controller.signal, product).then(result => { setData(result); }).catch(failure => { if (failure.name !== 'AbortError') setError(failure.message); }).finally(() => { if (!controller.signal.aborted) setRefreshing(false); });
    return () => controller.abort();
}, [range, revision, product]);
  const effectiveRange = range || data?.range || { start: '', end: '' };
  const selectedProducts = STOCK_PRODUCTS.filter(item => product === 'all' || item.id === product);
  const included = row => product === 'all' || row.product === product;
  const cards = selectedProducts.map(item => ({ ...item, ...(data?.balances.find(row => row.id === item.id) || { kg: null, knownBalanceKg: null, complete: false, reason: 'Stock not recorded.' }) }));
  return <div className="weekly-report stocks-page">{!refreshing && data?.schemaReady && (
  <PrintableInventoryReport
    cards={cards}
    data={data}
    product={product}
    range={effectiveRange}
  />
)}<ReportToolbar title="Stocks" products={STOCK_PRODUCTS} product={product} onProduct={setProduct} range={effectiveRange} onRange={setRange} onRefresh={() => setRevision(value => value + 1)} refreshing={refreshing}/>
  {data?.schemaReady && (
  <SectionNavigation
    sections={data.canEdit ? STOCK_SECTIONS : STAFF_STOCK_SECTIONS}
  />
)}
  
  {range && (
  <button
    type="button"
    className="stock-latest-button"
    onClick={() => setRange(null)}
  >
    Show Latest Stock
  </button>
)}
  <p className="report-status" role="status">
  {refreshing
    ? 'Loading inventory…'
    : data
      ? `Closing balances as of ${data.range.end}.`
      : ''}
</p>

{!range && data?.schemaReady && data.range.end < data.today && (
  <p className="recommendation-callout">
    Showing the latest complete closing stock balance
    as of {data.range.end}. More recent inventory
    records are incomplete.
  </p>
)}{notice && <p role="status">{notice}</p>}{error && <p role="alert" className="inventory-alert">{error}</p>}{data && !data.schemaReady && <p role="alert" className="inventory-alert">Import database/inventory-count-update.sql in phpMyAdmin, then refresh this page.</p>}{data?.schemaReady && <><div className="stocks-grid"><div
  id="stock-overview"
  className="stock-cards quick-link-section"
>{cards.map(item => <StockCard key={item.id} item={item}/>)}</div><StockTotal cards={cards}/><InventoryChart
    rows={data.inventory.filter(included)}
    products={selectedProducts}
  />
 </div>

<ProductInformation />

{data.canEdit ? <EntryForm products={data.products} today={data.today} onSaved={message => { setNotice(message); setRange(null); setRevision(value => value + 1); }}/> : <p className="inventory-hint">Only the owner can record inventory. Staff can view balances and records.</p>}<History movements={data.movements.filter(included)} counts={data.counts.filter(included)}/></>}</div>;
}
