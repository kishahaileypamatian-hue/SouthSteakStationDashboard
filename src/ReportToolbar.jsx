import { useState } from 'react';

function Icon({ name }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">{name === 'calendar' ? <><rect x="3" y="5" width="18" height="17" rx="1"/><path d="M3 10h18M7 2v6m5-6v6m5-6v6M7 13h2m2 0h2m2 0h2M7 17h2m2 0h2m2 0h2"/></> : name === 'refresh' ? <path d="M20 9a8 8 0 0 0-14-4L3 8m0-5v5h5M4 15a8 8 0 0 0 14 4l3-3m0 5v-5h-5"/> : <path d="m12 2 9 5v10l-9 5-9-5V7Zm0 10v10M3 7l9 5 9-5M7 4l10 6"/>}</svg>;
}

export default function ReportToolbar({ title, products, product, onProduct, range, onRange, onRefresh, refreshing, onLogout, refreshLabel = 'Refresh stocks' }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(range);
  const [error, setError] = useState('');
  return <header className="report-toolbar"><h1>{title}</h1><div className="report-controls">
    <label className="product-control"><Icon name="product"/><select aria-label="Product" value={product} onChange={event => onProduct(event.target.value)}><option value="all">All Products</option>{products.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    <div className="date-control"><button className="report-icon-button" aria-label="Choose date range" aria-expanded={open} aria-controls="stock-date-range" onClick={() => { setDraft(range); setError(''); setOpen(!open); }}><Icon name="calendar"/></button>
      {open && <form id="stock-date-range" className="date-range-panel" noValidate onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }} onSubmit={event => {
        event.preventDefault();
        if (!draft.start || !draft.end) return setError('Choose a start and end date.');
        if (draft.start > draft.end) return setError('End date must be on or after start date.');
        onRange(draft); setOpen(false); setError('');
      }}><label>Start date<input type="date" value={draft.start} onChange={event => setDraft({ ...draft, start: event.target.value })}/></label><label>End date<input type="date" value={draft.end} onChange={event => setDraft({ ...draft, end: event.target.value })}/></label>{error && <p role="alert">{error}</p>}<button type="submit">Apply range</button></form>}
    </div>
    <button className="report-icon-button refresh-button" aria-label={refreshLabel} aria-busy={refreshing} disabled={refreshing} onClick={() => { setOpen(false); setError(''); onRefresh(); }}><Icon name="refresh"/></button>
    <button className="report-logout" onClick={onLogout}>Logout</button>
  </div></header>;
}
