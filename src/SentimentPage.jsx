import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { loadSentiments, importFeedback, reviewFeedback } from './data/sentimentData';
import SentimentCharts from './SentimentCharts';
import FeedbackWordCloud from './FeedbackWordCloud';
import SectionNavigation from './SectionNavigation';
import './sentiment.css';
import InterpretationGuide from './InterpretationGuide';
import PrintableSentimentReport from './PrintableSentimentReport';
import './print.css';

function MoodFace({ type, selected, onClick }) {
const palette = {
  negative: { bg: '#dc2626', inner: '#b91c1c', mouth: '#111111' },
  neutral: { bg: '#dca008', inner: '#b8860b', mouth: '#111111' },
  positive: { bg: '#16a34a', inner: '#15803d', mouth: '#111111' },
};

  const color = palette[type];

  return (
    <button type="button" className={`sentiment-face sentiment-face-${type} ${selected ? 'is-selected' : ''}`} onClick={onClick} aria-label={`${type} sentiment`} aria-pressed={selected}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="38" fill={color.bg} stroke="#1a1a1a" strokeWidth="7"/>
        <circle cx="36" cy="42" r="4.5" fill="#1a1a1a"/>
        <circle cx="64" cy="42" r="4.5" fill="#1a1a1a"/>
        {type === 'negative' && (
          <path d="M31 58 C38 48, 63 48, 69 58" fill="none" stroke="#1a1a1a" strokeWidth="6" strokeLinecap="round"/>
        )}
        {type === 'neutral' && (
          <path d="M31 58 H69" stroke="#1a1a1a" strokeWidth="6" strokeLinecap="round"/>
        )}
        {type === 'positive' && (
          <path d="M31 58 C38 70, 63 70, 69 58" fill="none" stroke="#1a1a1a" strokeWidth="6" strokeLinecap="round"/>
        )}
      </svg>
    </button>
  );
}

const productLabel = codes => codes.length ? codes.map(code => code === 'ribeye' ? 'Ribeye' : 'Wagyu').join(' + ') : 'General / unassigned';
const labelText = label => label ? label[0].toUpperCase() + label.slice(1) : 'Unanalyzed';

function FeedbackImport({ onSaved }) {
  const [file, setFile] = useState(null);
  const [platform, setPlatform] = useState('import');
  const [preview, setPreview] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  function reset() { setPreview(null); setConfirmed(false); setError(''); }
  async function run(action) {
    if (saving.current) return;
    if (!file) return setError('Choose a file first.');
    if (!/\.(xlsx|csv)$/i.test(file.name) || file.size === 0 || file.size > 8 * 1024 * 1024) return setError('Choose a non-empty .xlsx or UTF-8 .csv file up to 8 MB.');
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await importFeedback(file, platform, action, preview?.previewKey || '', confirmed);
      if (action === 'preview') { setPreview(result); setConfirmed(false); }
      else { onSaved(result.message); setPreview(null); setConfirmed(false); }
    } catch (failure) { setError(failure.message); }
    finally { saving.current = false; setBusy(false); }
  }
  return <section className="feedback-import" aria-labelledby="feedback-import-title"><h2 id="feedback-import-title">Import Feedback</h2><p>Use DATE, NAME, KEYWORDS and POST as column headers. NAME and KEYWORDS may be blank; DATE and POST are required. Excel dates are accepted. For CSV use YYYY-MM-DD and UTF-8 encoding. Blank rows are skipped.</p><details><summary>Format and product assignment</summary><p>You can import several years in one file, including the 2020 feedback in your workbook. Each non-empty worksheet needs its own header row. Use up to 5,000 feedback entries per import.</p><p>Optional PRODUCT values: ribeye, wagyu, both or general. With no PRODUCT value, product names are matched in the post and keywords. Generic “steak” feedback stays General / unassigned. Both-product reviews are not copied into separate reviews.</p><a href="/feedback-import-template.csv" download>Download CSV column template</a></details><fieldset disabled={busy}><label>Feedback source<select value={platform} onChange={event => { setPlatform(event.target.value); reset(); }}><option value="import">Unspecified source</option><option value="facebook">Facebook</option><option value="website">Website</option><option value="other">Other</option></select></label><label>Excel or CSV file<input type="file" accept=".xlsx,.csv" onChange={event => { setFile(event.target.files?.[0] || null); reset(); }}/></label><button type="button" onClick={() => run('preview')} disabled={!file}>{busy ? 'Processing…' : 'Preview feedback'}</button></fieldset>{error && <p className="feedback-alert" role="alert">{error}</p>}{preview && <div className="feedback-preview"><h3>{preview.fileName}</h3><div className="feedback-import-totals">{[['New reviews',preview.summary.newReviews],['Duplicates skipped',preview.summary.duplicates],['Metadata conflicts',preview.summary.conflicts],['Invalid rows',preview.summary.rejected],['Blank rows skipped',preview.summary.blankRowsSkipped]].map(([name, count]) => <p key={name}><strong>{count}</strong> {name}</p>)}</div><p>Automatic classifications for new reviews: {preview.summary.positive} positive, {preview.summary.neutral} neutral, {preview.summary.negative} negative. Manual verification is optional.</p>{preview.dateRange && <p>New feedback dates: {preview.dateRange.start} – {preview.dateRange.end}.</p>}<p>Showing {preview.rows.length} of {preview.rowCount} nonblank rows. All valid new rows will be processed.</p><div className="feedback-scroll"><table><thead><tr><th>Sheet / row</th><th>Date</th><th>Customer</th><th>Product</th><th>Post</th><th>Status / label</th></tr></thead><tbody>{preview.rows.map(row => <tr key={`${row.sheet}-${row.row}`}><td>{row.sheet} / {row.row}</td><td>{row.date || 'Invalid'}</td><td>{row.name || '—'}</td><td>{productLabel(row.products)}</td><td>{row.post}</td><td>{row.status} · {labelText(row.sentiment)}<br/>{row.reason}</td></tr>)}</tbody></table></div>{preview.issueCount > 0 && <details><summary>{preview.issueCount} skipped or conflicting row(s)</summary><ul>{preview.issues.map(issue => <li key={`${issue.sheet}-${issue.row}`}>{issue.sheet}, row {issue.row}: {issue.message}</li>)}</ul></details>}<label className="feedback-check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>I reviewed the import preview and confirm the import of valid feedback entries.</label><button type="button" className="feedback-primary" disabled={busy || !confirmed || preview.summary.newReviews === 0} onClick={() => run('commit')}>{busy ? 'Importing…' : 'Import valid feedback'}</button></div>}</section>;
}

function ReviewForm({ row, onSaved }) {
  const [label, setLabel] = useState(row.sentiment || 'neutral');
  const [products, setProducts] = useState(row.products.length === 2 ? 'both' : row.products[0] || 'general');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(null);
  const saving = useRef(false);
  async function submit(event) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    requestId.current ||= crypto.randomUUID();
    try {
      const result = await reviewFeedback({ reviewId: row.id, baseResultId: row.resultId, sentiment: label, products: products === 'both' ? ['ribeye','wagyu'] : products === 'general' ? [] : [products], note, requestId: requestId.current });
      requestId.current = null;
      onSaved(result.message);
    } catch (failure) { setError(failure.message); }
    finally { saving.current = false; setBusy(false); }
  }
  return <details className="feedback-review"><summary>{row.needsReview ? 'Review classification (optional)' : 'Edit verified classification'}</summary><form onSubmit={submit}><fieldset disabled={busy}><label>Sentiment<select value={label} onChange={event => setLabel(event.target.value)}><option value="positive">Positive</option><option value="neutral">Neutral</option><option value="negative">Negative</option></select></label><label>Product assignment<select value={products} onChange={event => setProducts(event.target.value)}><option value="general">General / unassigned</option><option value="ribeye">Ribeye</option><option value="wagyu">Wagyu</option><option value="both">Both products</option></select></label><label>Review note<input type="text" required maxLength={500} value={note} onChange={event => setNote(event.target.value)} placeholder="Reason for confirming or changing this result"/></label><button type="submit">{busy ? 'Saving…' : 'Save reviewed result'}</button></fieldset>{error && <p className="feedback-alert" role="alert">{error}</p>}</form></details>;
}

const SENTIMENT_SECTIONS = [
  { id: 'sentiment-overview', label: 'Overview' },
  { id: 'sentiment-history', label: 'Historical Trends' },
  { id: 'sentiment-wordcloud', label: 'Word Clouds' },
  { id: 'sentiment-records', label: 'Feedback Records' },
];

export default function SentimentPage() {
  const { onLogout } = useOutletContext();
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({ start: '', end: '', product: 'all', sentiment: 'all', pending: '0', page: '1', search: '' });
  const [draft, setDraft] = useState({ start: '', end: '' });
  const [search, setSearch] = useState('');
  const [dateOpen, setDateOpen] = useState(false);
  const [dateError, setDateError] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setData(null);
    setError('');
    loadSentiments(filters, controller.signal).then(setData).catch(failure => { if (failure.name !== 'AbortError') setError(failure.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, revision]);
  function change(values) { setFilters(previous => ({ ...previous, ...values, page: '1' })); }
  function saved(message) { setNotice(message); setImportOpen(false); change({}); setRevision(value => value + 1); }
  function applyDate(event) {
    event.preventDefault();
    if (!draft.start || !draft.end || draft.start > draft.end) return setDateError('Choose a valid start and end date.');
    change(draft); setDateOpen(false); setDateError('');
  }
  const total = data?.summary.total || 0;
  return <div className="sentiment-page feedback-page">{!loading && data && (
  <PrintableSentimentReport
    data={data}
    filters={filters}
  />
)}<header className="sentiment-header"><h1>Sentiment Analysis</h1><div className="sentiment-controls"><label className="feedback-product-label">Product<select aria-label="Feedback product" value={filters.product} onChange={event => change({ product: event.target.value })}><option value="all">All Products</option><option value="ribeye">Ribeye</option><option value="wagyu">Wagyu</option><option value="general">General / unassigned</option></select></label><div className="sentiment-date-control"><button type="button" aria-label="Choose feedback date range" aria-expanded={dateOpen} onClick={() => { setDraft({ start: filters.start, end: filters.end }); setDateError(''); setDateOpen(!dateOpen); }}>Date range</button>{dateOpen && <form className="sentiment-date-range-panel" onSubmit={applyDate}><label>Start date<input type="date" min="1900-01-01" max={data?.today} value={draft.start} onChange={event => setDraft(previous => ({ ...previous, start: event.target.value }))}/></label><label>End date<input type="date" min="1900-01-01" max={data?.today} value={draft.end} onChange={event => setDraft(previous => ({ ...previous, end: event.target.value }))}/></label>{dateError && <p role="alert">{dateError}</p>}<div className="sentiment-date-actions"><button type="button" onClick={() => { change({ start: '', end: '' }); setDateOpen(false); }}>Clear</button><button type="submit">Apply range</button></div></form>}</div><button type="button" disabled={loading} onClick={() => setRevision(value => value + 1)}>Refresh</button>
<button
  type="button"
  className="report-print-button"
  disabled={loading || !data}
  onClick={() => window.print()}
>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    aria-hidden="true"
  >
    <path d="M6 9V3h12v6"/>
    <rect x="3" y="9" width="18" height="9" rx="2"/>
    <path d="M6 14h12v7H6zM17 12h1"/>
  </svg>

  Print Report
</button>
  </div></header>

<SectionNavigation sections={SENTIMENT_SECTIONS}/>

<p className="sentiment-range-summary">{filters.start ? `${filters.start} – ${filters.end}` : 'All feedback dates'}{data?.availableRange.start && ` · Data available: ${data.availableRange.start} – ${data.availableRange.end}`}</p>{error && <p className="feedback-alert" role="alert">{error}</p>}{notice && <p className="feedback-success" role="status">{notice}</p>}
  {data?.canEdit && <button type="button" className="feedback-primary" aria-expanded={importOpen} onClick={() => setImportOpen(!importOpen)}>{importOpen ? 'Close import' : 'Import Feedback'}</button>}{data?.canEdit && importOpen && <FeedbackImport onSaved={saved}/>}<p role="status">{loading ? 'Loading saved feedback…' : `${total} matching feedback entries`}</p>{data && <><div
  id="sentiment-overview"
  className="sentiment-card quick-link-section"
><div className="sentiment-row">{['negative','neutral','positive'].map(type => <div className="sentiment-item" key={type}><MoodFace type={type} selected={filters.sentiment === type} onClick={() => change({ sentiment: filters.sentiment === type ? 'all' : type })}/><span>{labelText(type)}</span><strong>{data.summary[type]} · {total ? (data.summary[type] / total * 100).toFixed(1) : '0.0'}%</strong></div>)}</div>{filters.sentiment !== 'all' && <div className="sentiment-scale"><div className="sentiment-track"/><div className={`sentiment-indicator sentiment-indicator-${filters.sentiment}`}/></div>}<button type="button" className="feedback-show-all" onClick={() => change({ sentiment: 'all' })}>Show all sentiments</button>
<InterpretationGuide
  title="Understanding sentiment distribution"
  purpose="Monitor customer perceptions and identify feedback that may require further attention."
>
  <p>
    The displayed counts indicate the number of
    customer reviews classified as positive,
    neutral, or negative.
  </p>

  <p>
    Each percentage represents the proportion of
    matching feedback records belonging to the
    corresponding sentiment category.
  </p>

  <p>
    These percentages describe the available feedback
    dataset and should not be interpreted as the
    satisfaction rate of all customers.
  </p>
</InterpretationGuide>
</div><div className="feedback-report-controls"><form onSubmit={event => { event.preventDefault(); change({ search: search.trim() }); }}><label>Search feedback<input type="search" maxLength={200} value={search} onChange={event => setSearch(event.target.value)} placeholder="Customer, keyword or post"/></label><button type="submit">Search</button></form><label className="feedback-check"><input type="checkbox" checked={filters.pending === '1'} onChange={event => change({ pending: event.target.checked ? '1' : '0' })}/>Unverified results only</label></div>
  <div
  id="sentiment-history"
  className="quick-link-section"
>
  <SentimentCharts historical={data.historicalSentiment}/>
</div>

<section
  id="sentiment-wordcloud"
  className="quick-link-section sentiment-wordclouds"
>
  <div className="sentiment-wordclouds-heading">
    <h2>Customer Feedback Word Clouds</h2>

    <p>
      Frequently occurring words grouped by
      customer feedback sentiment classification.
    </p>


<InterpretationGuide
  title="Understanding word frequency"
  purpose="Identify recurring customer feedback topics and potential areas for product or service improvement."
>
  <p>
    Customer reviews are grouped by their overall
    sentiment classification before word frequencies
    are calculated independently for each category.
  </p>

  <p>
    Larger words represent higher occurrence
    frequencies within the corresponding group.
    Word size does not indicate sentiment strength
    or classification confidence.
  </p>

  <p>
    Words should be interpreted together with the
    original customer reviews to understand
    their context.
  </p>
</InterpretationGuide>

  </div>

  <div className="sentiment-wordcloud-grid">

    <FeedbackWordCloud
      data={data.wordClouds?.positive}
      sentiment="positive"
      title="Positive Feedback Word Cloud"
    />

    <FeedbackWordCloud
      data={data.wordClouds?.neutral}
      sentiment="neutral"
      title="Neutral Feedback Word Cloud"
    />

    <FeedbackWordCloud
      data={data.wordClouds?.negative}
      sentiment="negative"
      title="Negative Feedback Word Cloud"
    />

  </div>
</section>


<section
  id="sentiment-records"
  className="feedback-results quick-link-section"
  aria-label="Saved feedback results"
>
    <h2>{labelText(filters.sentiment === 'all' ? null : filters.sentiment) === 'Unanalyzed' ? 'All Feedback' : `${labelText(filters.sentiment)} Feedback`} · {data.totalRows}</h2><div className="feedback-scroll"><table><thead><tr><th>Date / customer</th><th>Product / source</th><th>Feedback</th><th>Sentiment / review</th></tr></thead><tbody>{data.rows.map(row => <tr key={`${row.id}-${row.resultId}`}><td>{row.date}<br/>{row.name || 'Unnamed customer'}</td><td>{productLabel(row.products)}<br/>{row.platform}</td><td><p className="feedback-post">{row.post}</p>{row.keywords && <p>Keywords: {row.keywords}</p>}</td><td><strong className={`feedback-label ${row.sentiment || 'neutral'}`}>{labelText(row.sentiment)}</strong><p>{!row.sentiment ? 'Not yet analyzed' : row.needsReview ? 'Automatically classified' : 'Owner verified'}</p>{row.reviewNote && <p>Review note: {row.reviewNote}</p>}{data.canEdit && <ReviewForm row={row} onSaved={saved}/>}</td></tr>)}{!data.rows.length && <tr><td colSpan="4">No feedback matches these filters. {total === 0 ? 'Import a feedback file or clear the filters.' : 'Choose another sentiment.'}</td></tr>}</tbody></table></div><div className="feedback-pagination"><button type="button" disabled={data.page <= 1} onClick={() => setFilters(previous => ({ ...previous, page: String(data.page - 1) }))}>Previous</button><span>Page {data.page} of {data.pages}</span><button type="button" disabled={data.page >= data.pages} onClick={() => setFilters(previous => ({ ...previous, page: String(data.page + 1) }))}>Next</button></div></section></>}</div>;
}
