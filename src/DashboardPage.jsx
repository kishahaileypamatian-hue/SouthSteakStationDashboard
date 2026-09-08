import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { DEFAULT_RANGE, PRODUCTS, loadDashboardData, selectDashboardData } from './data/dashboardData';
import { DemandChart, SalesChart, ShareChart } from './ReportCharts';
import './report.css';

function ToolbarIcon({ name }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">{name === 'calendar' ? <><rect x="3" y="5" width="18" height="17" rx="1"/><path d="M3 10h18M7 2v6m5-6v6m5-6v6M7 13h2m2 0h2m2 0h2M7 16h2m2 0h2m2 0h2M7 19h2m2 0h2m2 0h2"/></> : name === 'refresh' ? <><path d="M20 9a8 8 0 0 0-14-4L3 8m0-5v5h5M4 15a8 8 0 0 0 14 4l3-3m0 5v-5h-5"/></> : <><path d="m12 2 9 5v10l-9 5-9-5V7Zm0 10v10M3 7l9 5 9-5M7 4l10 6"/></>}</svg>;
}

export default function DashboardPage() {
  const { onLogout } = useOutletContext();
  const [data, setData] = useState(loadDashboardData);
  const [product, setProduct] = useState('all');
  const [range, setRange] = useState(DEFAULT_RANGE);
  const [draft, setDraft] = useState(DEFAULT_RANGE);
  const [dateOpen, setDateOpen] = useState(false);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const selected = selectDashboardData(data, product, range);
  const customRange = range.start !== DEFAULT_RANGE.start || range.end !== DEFAULT_RANGE.end;
  function applyRange(event) {
    event.preventDefault();
    if (!draft.start || !draft.end) return setError('Choose a start and end date.');
    if (draft.start > draft.end) return setError('End date must be on or after start date.');
    setRange({ ...draft }); setError(''); setDateOpen(false); setNotice('Date range updated.');
  }
  async function refresh() {
    setRefreshing(true); setNotice('');
    await new Promise(resolve => setTimeout(resolve, 500));
    setData(loadDashboardData()); setProduct('all'); setRange(DEFAULT_RANGE); setDraft(DEFAULT_RANGE); setDateOpen(false); setError(''); setRefreshing(false); setNotice('Latest mock data restored.');
  }
  return <div className="weekly-report">
    <header className="report-toolbar"><h1>Weekly Report</h1><div className="report-controls">
      <label className="product-control"><ToolbarIcon name="product"/><select aria-label="Product" value={product} onChange={event => { setProduct(event.target.value); setNotice(''); }}><option value="all">All Products</option>{PRODUCTS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <div className="date-control"><button className="report-icon-button" aria-label="Choose date range" aria-expanded={dateOpen} aria-controls="date-range-panel" onClick={() => { setDraft(range); setError(''); setDateOpen(!dateOpen); }}><ToolbarIcon name="calendar"/></button>
      {dateOpen && <form id="date-range-panel" className="date-range-panel" onSubmit={applyRange} noValidate onKeyDown={event => { if (event.key === 'Escape') setDateOpen(false); }}><label>Start date<input type="date" value={draft.start} onChange={event => setDraft({ ...draft, start: event.target.value })}/></label><label>End date<input type="date" value={draft.end} onChange={event => setDraft({ ...draft, end: event.target.value })}/></label>{error && <p role="alert">{error}</p>}<button type="submit">Apply range</button></form>}</div>
      <button className="report-icon-button refresh-button" aria-label="Refresh report" disabled={refreshing} aria-busy={refreshing} onClick={refresh}><ToolbarIcon name="refresh"/></button>
      <button className="report-logout" onClick={onLogout}>Logout</button>
    </div></header>
    {customRange && <p className="range-summary">{range.start} – {range.end}</p>}
    <p className="report-status" role="status">{refreshing ? 'Refreshing report…' : notice}</p>
    <DemandChart rows={selected.demand}/><div className="report-bottom"><SalesChart rows={selected.trend}/><ShareChart shares={selected.shares}/></div>
  </div>;
}
