import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  loadImportSettings,
  uploadSales,
  loadProductPrices,
  saveProductPrice
} from './data/importData';
import SectionNavigation from './SectionNavigation';
import ManualSalesForm from './ManualSalesForm';
import './import.css';

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const number = value => Number(value).toLocaleString('en-PH', { maximumFractionDigits: 3 });
const money = value => Number(value).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });

export default function ImportDataPage() {
  const [activeTab, setActiveTab] = useState('import');
  const [manualBusy, setManualBusy] = useState(false);
  const [settings, setSettings] = useState(null);
  const [product, setProduct] = useState('ribeye');
  const [importType, setImportType] = useState('new');
  const [year, setYear] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');
  const [acknowledge, setAcknowledge] = useState(false);
  const [acknowledgeMonthly, setAcknowledgeMonthly] = useState(false);
  const [acknowledgeCorrection, setAcknowledgeCorrection] = useState(false);
  const [retry, setRetry] = useState(0);
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [priceProduct, setPriceProduct] = useState('ribeye');
  const [priceAmount, setPriceAmount] = useState('');
  const [priceDate, setPriceDate] = useState('');
  const [priceHistory, setPriceHistory] = useState([]);
  const [priceLoading, setPriceLoading] = useState(false);
  const [priceSaving, setPriceSaving] = useState(false);
  const [priceError, setPriceError] = useState('');
  const [priceSuccess, setPriceSuccess] = useState('');

  const hasMonthlyMismatches = (preview?.monthlyMismatchCount ?? 0) > 0;

  const needsAcknowledgment =
  (preview?.issueCount ?? 0) > 0 || hasMonthlyMismatches;

  useEffect(() => {
    let active = true;
    setError(null);
    loadImportSettings().then(value => {
      if (active) { setSettings(value); setYear(String(value.currentYear)); }
    }).catch(failure => { if (active) setError(failure); });
    return () => { active = false; };
  }, [retry]);

  function clearPreview() {
    setPreview(null);
    setResult(null);
    setError(null);
    setAcknowledge(false);
    setAcknowledgeMonthly(false);
    setAcknowledgeCorrection(false);
  }

  function downloadTemplate() {
    const templateYear = year === 'all' ? settings.currentYear : Number(year);
    const rows = [[templateYear, ...Array.from({ length: 31 }, (_, index) => index + 1), 'VOLUME', 'VALUE'], ...months.map(month => [month, ...Array(33).fill('')])];
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${product}-${templateYear}-template.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function submit(action) {
    setError(null);
    if (!file || !/\.(csv|xlsx)$/i.test(file.name)) {
      setError(new Error('Select a .csv or .xlsx file.'));
      return;
    }
    if (!file.size || file.size > settings.maxFileBytes) {
      setError(new Error('Choose a non-empty file up to 8 MB.'));
      return;
    }
    setBusy(action);
    try {
    const data = await uploadSales({
      file,
      product,
      year,
      action,
      importType,
      previewKey: preview?.previewKey,
      acknowledgeIssues: acknowledge,
      acknowledgeMonthly: acknowledgeMonthly,
      acknowledgeCorrection: acknowledgeCorrection
    });
      if (action === 'preview') {
  setPreview(data);
  setResult(null);
  setAcknowledge(false);
  setAcknowledgeMonthly(false);
  setAcknowledgeCorrection(false);
}
      else { setResult(data); setPreview(null); }
    } catch (failure) {
      setError(failure);
      if (action === 'preview') setPreview(null);
    } finally {
      setBusy('');
    }
  }


  async function handleSavePrice() {
    setPriceError('');
    setPriceSuccess('');

    if (!priceAmount || Number(priceAmount) <= 0) {
      setPriceError('Enter a valid price greater than zero.');
      return;
    }

    if (!priceDate) {
      setPriceError('Please select an effective date.');
      return;
    }

    setPriceSaving(true);

    try {
      const result = await saveProductPrice({
        product: priceProduct,
        price: priceAmount,
        effectiveDate: priceDate
      });

      setPriceSuccess(result.message);
      setPriceAmount('');

      const history = await loadProductPrices();
      setPriceHistory(history.prices || []);

    } catch (failure) {
      setPriceError(failure.message);
    } finally {
      setPriceSaving(false);
    }
  }

  
  async function handleOpenPriceModal() {
    setShowPriceModal(true);
    setPriceError('');
    setPriceSuccess('');
    setPriceLoading(true);

    try {
      const data = await loadProductPrices();
      setPriceHistory(data.prices || []);
    } catch (failure) {
      setPriceError(failure.message);
    } finally {
      setPriceLoading(false);
    }
  }

  const importSections = useMemo(() => [
    { id: 'sales-import-form', label: 'Sales Import' },
    { id: 'required-file-format', label: 'Required File Format' },
    ...(preview ? [{ id: 'import-preview', label: 'Import Preview' }] : []),
    ...(result ? [{ id: 'import-results', label: 'Import Results' }] : [])
  ], [preview, result]);


  return <section className="sales-import">
    <header className="import-heading"><div><h1>Import Data</h1><p>Daily steak sales · Sucat hub</p></div>
    </header>


<div
  className="import-subtabs"
  aria-label="Sales entry method"
>
  <button
    type="button"
    className={`import-tab ${
      activeTab === 'import' ? 'active' : ''
    }`}
    aria-pressed={activeTab === 'import'}
    disabled={!!busy || manualBusy}
    onClick={() => setActiveTab('import')}
  >
    Import Sales
  </button>

  <button
    type="button"
    className={`import-tab ${
      activeTab === 'manual' ? 'active' : ''
    }`}
    aria-pressed={activeTab === 'manual'}
    disabled={!!busy || manualBusy}
    onClick={() => setActiveTab('manual')}
  >
    Manual Recording
  </button>
</div>

{activeTab === 'manual' && (
  <ManualSalesForm
    onBusyChange={setManualBusy}
  />
)}
<div hidden={activeTab !== 'import'}>
    {settings && (
  <SectionNavigation sections={importSections}/>
)}
    {error && <div className="import-error" role="alert"><p>{error.message}</p>{error.details?.length > 0 && <ul>{error.details.map((detail, index) => <li key={index}>{typeof detail === 'string' ? detail : JSON.stringify(detail)}</li>)}</ul>}{!settings && <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>}</div>}
    {!settings && !error && <p role="status">Loading import settings…</p>}
    {settings && <>
      <form
  id="sales-import-form"
  className="quick-link-section"
  onSubmit={event => {
    event.preventDefault();
    submit('preview');
  }}
>
        <fieldset disabled={!!busy} className="import-controls"><legend>Sales file</legend>
        <div>
  <span className="import-label">1. Import Type</span>

  <div className="import-products">
    <label>
      <input
        type="radio"
        name="importType"
        value="new"
        checked={importType === 'new'}
        onChange={() => {
          setImportType('new');
          clearPreview();
        }}
      />
      New Sales Data
    </label>

    <label>
      <input
        type="radio"
        name="importType"
        value="correction"
        checked={importType === 'correction'}
        onChange={() => {
          setImportType('correction');
          clearPreview();
        }}
      />
      Correct Existing Sales Data
    </label>
  </div>

  <small>
    {importType === 'new'
      ? 'Import new sales records without overwriting existing records.'
      : 'Update incorrect sales quantities, add missing records, and retain matching records. Blank cells will be skipped.'}
  </small>
</div>
          <div><span className="import-label">2. Product</span><div className="import-products">{['ribeye', 'wagyu'].map(value => <label key={value}><input type="radio" name="product" value={value} checked={product === value} onChange={() => { setProduct(value); clearPreview(); }}/>{value === 'ribeye' ? 'Ribeye' : 'Wagyu'}</label>)}</div></div>
          <label className="import-label">3. Year<select value={year} onChange={event => { setYear(event.target.value); clearPreview(); }}><option value="all">All years in file</option>{Array.from({ length: settings.currentYear - settings.firstYear + 1 }, (_, index) => settings.firstYear + index).map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="import-label">4. CSV or Excel file<input type="file" accept=".csv,.xlsx" required onChange={event => { setFile(event.target.files?.[0] || null); clearPreview(); }}/><small>Maximum 8 MB. Save older .xls files as .xlsx.</small></label>
<div className="import-actions">
  <button
    type="submit"
    className="import-primary"
    disabled={!file}
  >
    {busy === 'preview'
  ? 'Checking file…'
  : importType === 'correction'
    ? 'Preview Corrections'
    : 'Preview Data'}
  </button>

  <button type="button" onClick={downloadTemplate}>
    Download CSV Template
  </button>

  <button
    type="button"
    onClick={handleOpenPriceModal}
  >
    Change Product Prices
  </button>
</div>
        </fieldset>
      </form>
      <details
  id="required-file-format"
  className="import-format quick-link-section"
  open
><summary>Required file format</summary><p>Use one year block per year with all 12 month rows, stacked vertically in the same worksheet.</p><div className="import-scroll"><table><thead><tr><th>Column A</th><th>Columns B–AF</th><th>Columns AG–AH</th></tr></thead><tbody><tr><td>Year, e.g. 2025</td><td>Day headers: 1, 2, …, 31</td><td>Optional VOLUME and VALUE</td></tr><tr><td>January through December</td><td>Daily quantity in kilograms</td><td>Totals are recalculated</td></tr></tbody></table></div><p>{importType === 'correction'
  ? 'Blank daily cells are skipped. Enter an explicit zero to correct a recorded quantity to zero.'
  : 'Blank daily cells mean zero sales. Blank cells for future dates are skipped.'} Only years from 2021 through {settings.currentYear}{' '}<em className="current-year-note">(current present year)</em> are accepted.</p><p>For a workbook containing both products, include “Ribeye” or “Wagyu” in each worksheet name. The chosen product determines which worksheet is read. CSV files contain one product.</p></details>
      {preview && <section
  id="import-preview"
  className="import-preview quick-link-section"
  aria-label="Import preview"
><h2>
  {importType === 'correction'
    ? 'Review before correcting sales'
    : 'Review before importing'}
</h2><p>{preview.fileName} · {preview.product === 'ribeye' ? 'Ribeye' : 'Wagyu'} · Detected years: {preview.detectedYears.join(', ')}</p><div className="import-scroll"><table><thead><tr><th>Selected year</th><th>Valid daily records</th><th>Quantity</th><th>Revenue</th></tr></thead><tbody>{preview.yearTotals.map(row => <tr key={row.year}><td>{row.year}</td><td>{number(row.validRecords)}</td><td>{number(row.quantityKg)} kg</td><td>{money(row.revenuePhp)}</td></tr>)}</tbody></table></div><p>New records: <strong>{number(preview.summary.newRecords)}</strong> · Matching existing records skipped: {number(preview.summary.existingMatches)} · Conflicts: {number(preview.summary.conflicts)}</p><p>To be added: <strong>{number(preview.summary.newQuantityKg)} kg</strong> · <strong>{money(preview.summary.newRevenuePhp)}</strong></p><p>Zero-sale records to add: {number(preview.summary.newZeroSales)} · Future blank cells skipped: {number(preview.summary.futureBlankSkipped)}</p>
      
      {importType === 'correction' && (
  <div className="import-monthly-checks">
    <h3>Sales Correction Summary</h3>

    <p>
      Records to update:{' '}
      <strong>
        {number(preview.summary.updatedRecords ?? 0)}
      </strong>
      {' · '}
      Matching records retained:{' '}
      <strong>
        {number(preview.summary.existingMatches ?? 0)}
      </strong>
      {' · '}
      Blank cells skipped:{' '}
      <strong>
        {number(preview.summary.correctionBlankSkipped ?? 0)}
      </strong>
    </p>

    <p>
      Net quantity adjustment:{' '}
      <strong>
        {number(preview.summary.quantityDifferenceKg ?? 0)} kg
      </strong>
    </p>

    <p>
      Net revenue adjustment:{' '}
      <strong>
        {money(preview.summary.revenueDifferencePhp ?? 0)}
      </strong>
    </p>

    {preview.corrections?.length > 0 ? (
      <>
        <h3>Proposed Sales Corrections</h3>

        <p>
          Only the following existing records require updates.
          Matching records will remain unchanged.
        </p>

        <div className="import-scroll">
          <table>
            <thead>
              <tr>
                <th>Sales Date</th>
                <th>Existing Quantity</th>
                <th>Corrected Quantity</th>
                <th>Difference</th>
                <th>Existing Revenue</th>
                <th>Corrected Revenue</th>
              </tr>
            </thead>

            <tbody>
              {preview.corrections.map(row => (
                <tr key={row.date}>
                  <td>{row.date}</td>

                  <td>
                    {row.previousQuantity == null
                      ? 'Not recorded'
                      : `${number(row.previousQuantity)} kg`}
                  </td>

                  <td>{number(row.correctedQuantity)} kg</td>

                  <td>
                    {row.quantityDifference > 0 ? '+' : ''}
                    {number(row.quantityDifference)} kg
                  </td>

                  <td>
                    {row.previousRevenue == null
                      ? 'Not recorded'
                      : money(row.previousRevenue)}
                  </td>

                  <td>{money(row.correctedRevenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ) : (
      <p>No existing sales quantities require correction.</p>
    )}
  </div>
)}

      {preview.monthlyChecks?.length > 0 && (
            <div className="import-monthly-checks">
              <h3>Monthly totals validation</h3>
              <p>
                Monthly totals from columns AG and AH are compared
                with the calculated totals from daily sales.
              </p> 

              <div className="import-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Calculated volume</th>
                      <th>Reported volume</th>
                      <th>Volume check</th>
                      <th>Calculated value</th>
                      <th>Reported value</th>
                      <th>Value check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.monthlyChecks.map((check, index) => (
                      <tr key={index}>
                        <td>{months[check.month - 1]} {check.year}</td>
                        <td>{number(check.calculated_volume_kg)} kg</td>
                        <td>
                          {check.reported_volume_kg === null
                            ? 'Not provided'
                            : `${number(check.reported_volume_kg)} kg`}
                        </td>
                        <td>
                          {check.volume_matches === null
                            ? 'Not checked'
                            : check.volume_matches ? 'Match' : 'Mismatch'}
                        </td>
                        <td>{money(check.calculated_value_php)}</td>
                        <td>
                          {check.reported_value_php === null
                            ? 'Not provided'
                            : money(check.reported_value_php)}
                        </td>
                        <td>
                          {check.value_matches === null
                            ? 'Not checked'
                            : check.value_matches ? 'Match' : 'Mismatch'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        {needsAcknowledgment && <div className="import-warning"><h3>{preview.issueCount} daily cells need review{(preview.monthlyMismatchCount ?? 0) > 0 &&` • ${preview.monthlyMismatchCount} monthly mismatches`}</h3><p>Flagged cells are excluded from new sales and saved for review. Existing conflicting records are preserved.</p><div className="import-scroll"><table><thead><tr><th>Worksheet</th><th>Cell</th><th>Issue</th></tr></thead><tbody>{preview.issues.map((issue, index) => <tr key={index}><td>{issue.sheet}</td><td>{issue.cell}</td><td>{issue.message}</td></tr>)}</tbody></table></div>{preview.issueCount > preview.issues.length && <p>Showing the first {preview.issues.length} issues. All issues are retained in the database.</p>}{preview.monthlyMismatchCount > 0 && (
  <>
    <h3>Monthly total mismatches</h3>
    <div className="import-scroll">
      <table>
        <thead>
          <tr>
            <th>Worksheet</th>
            <th>Month</th>
            <th>Calculated Volume</th>
            <th>Reported Volume</th>
            <th>Calculated Value</th>
            <th>Reported Value</th>
          </tr>
        </thead>
        <tbody>
          {preview.monthlyMismatches.map((check, index) => (
            <tr key={index}>
              <td>{check.sheet_name}</td>
              <td>{months[check.month - 1]} {check.year}</td>
              <td>{number(check.calculated_volume_kg)} kg</td>
              <td>{check.reported_volume_kg === null ? 'Not provided' : `${number(check.reported_volume_kg)} kg`}</td>
              <td>{money(check.calculated_value_php)}</td>
              <td>{check.reported_value_php === null ? 'Not provided' : money(check.reported_value_php)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div></>
)}

{preview.issueCount > 0 && (
  <label className="import-confirm">
    <input
      type="checkbox"
      disabled={!!busy}
      checked={acknowledge}
      onChange={event => setAcknowledge(event.target.checked)}
    />
    I acknowledge that flagged daily sales cells will be excluded from the import and kept for review.
  </label>
)}

{hasMonthlyMismatches && (
  <label className="import-confirm">
    <input
      type="checkbox"
      disabled={!!busy}
      checked={acknowledgeMonthly}
      onChange={event => setAcknowledgeMonthly(event.target.checked)}
    />
    I acknowledge that the monthly totals do not match. These discrepancies must be rechecked. If I proceed, the system will use the computed daily sales volume and calculated revenue, not the reported monthly totals in Excel.
  </label>
)}

</div>
}
        {importType === 'correction' && (
  <>
    {(preview.summary.updatedRecords > 0 ||
      preview.summary.newRecords > 0) ? (
      <label className="import-confirm">
        <input
          type="checkbox"
          disabled={!!busy}
          checked={acknowledgeCorrection}
          onChange={event =>
            setAcknowledgeCorrection(event.target.checked)
          }
        />
        I have reviewed the proposed sales corrections
        and confirm that the uploaded quantities are correct.
        Matching records will remain unchanged.
      </label>
    ) : (
      <p>No sales corrections are necessary.</p>
    )}
  </>
)}

<button
  type="button"
  className="import-primary"
  disabled={
    !!busy ||
    (preview.issueCount > 0 && !acknowledge) ||
    (hasMonthlyMismatches && !acknowledgeMonthly) ||
    (
      importType === 'correction' &&
      (
        !acknowledgeCorrection ||
        (
          (preview.summary.updatedRecords ?? 0) === 0 &&
          preview.summary.newRecords === 0
        )
      )
    )
  }
  onClick={() => submit('commit')}
>
  {busy === 'commit'
    ? 'Saving…'
    : importType === 'correction'
      ? 'Confirm Corrections'
      : 'Confirm Import'}
</button>
      </section>}
      {result && <div
  id="import-results"
  className="import-success quick-link-section"
  role="status"
><h2>{result.alreadyImported ? 'Already imported' : 'Import complete'}</h2><p>{result.message}</p>{result.summary && <p>{number(result.summary.newRecords)} records added · {number(result.summary.newQuantityKg)} kg · {money(result.summary.newRevenuePhp)}</p>}<Link to="/dashboard">View Sales Report</Link></div>}
    </>}
</div>
    {showPriceModal && (
  <div className="price-modal-overlay">
    <div className="price-modal">
      <div className="price-modal-header">
        <h2>Change Product Prices</h2>
        <button
          type="button"
          onClick={() => setShowPriceModal(false)}
        >
          ×
        </button>
      </div>

      <p>Manage the prices of your steak products.</p>


<div className="price-form">
  <label>
    Product
    <select
      value={priceProduct}
      onChange={event => setPriceProduct(event.target.value)}
    >
      <option value="ribeye">Ribeye</option>
      <option value="wagyu">Wagyu</option>
    </select>
  </label>

  <label>
    New Price per KG (₱)
    <input
      type="number"
      min="0.01"
      step="0.01"
      value={priceAmount}
      onChange={event => setPriceAmount(event.target.value)}
      placeholder="Enter new price"
    />
  </label>

  <label>
    Effective Date
    <input
      type="date"
      value={priceDate}
      onChange={event => setPriceDate(event.target.value)}
    />
  </label>

  {priceError && (
    <p className="import-error" role="alert">
      {priceError}
    </p>
  )}

  {priceSuccess && (
    <p className="import-success" role="status">
      {priceSuccess}
    </p>
  )}

  <button
    type="button"
    className="import-primary"
    onClick={handleSavePrice}
    disabled={priceSaving}
  >
    {priceSaving ? 'Saving...' : 'Save New Price'}
  </button>
</div>


  <div className="price-history">
    <h3>Price History</h3>

    {priceLoading ? (
      <p>Loading price history...</p>
    ) : (
      <>
        {priceHistory.filter(item => item.product === priceProduct).length === 0 ? (
          <p>No price records found for this product.</p>
        ) : (
          <div className="import-scroll">
            <table>
              <thead>
                <tr>
                  <th>Price per KG</th>
                  <th>Effective Date</th>
                </tr>
              </thead>
              <tbody>
                {priceHistory
                  .filter(item => item.product === priceProduct)
                  .map((item, index) => (
                    <tr key={`${item.product}-${item.effective_from}-${index}`}>
                      <td>{money(item.price_per_kg)}</td>
                      <td>{item.effective_from}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    )}
  </div>


    </div>
  </div>
)}
  </section>;
}