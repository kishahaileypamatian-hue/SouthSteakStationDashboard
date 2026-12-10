import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import ReportToolbar from './ReportToolbar';
import SectionNavigation from './SectionNavigation';
import { loadRecommendationData, forecastRange, forecastDemand, replenishmentReadiness, calculateReplenishment } from './data/recommendationData';
import './report.css';
import './recommendation.css';
import InterpretationGuide from './InterpretationGuide';
import PrintableRecommendationReport, {
  PrintableRecommendationSection
} from './PrintableRecommendationReport';

const kg = value => Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 });

const modelLabel = model => ({
  seasonal_naive_7: 'Weekly Seasonal Naive',
  linear_regression: 'Ridge-Regularized Linear Regression',
  recent_mean: 'Recent Mean',
  annual_scaled: 'Trend-Adjusted Annual Seasonal',
  croston: 'Croston',
  sba: 'Syntetos-Boylan Approximation (SBA)',
  tsb: 'Teunter-Syntetos-Babai (TSB)',
  holt_winters_7: 'Weekly Holt-Winters',
  holt_winters_365: 'Annual Holt-Winters'
}[model] ?? model ?? 'Unknown Model');

function PlanningForm({
  run,
  stock,
  asOf,
  today,
  settings,
  onSettingsChange
}) {
  const coverageDays = settings?.coverageDays ?? '7';
  const safetyKg = settings?.safetyKg ?? '0';

  const setCoverageDays = value =>
    onSettingsChange({ coverageDays: value });

  const setSafetyKg = value =>
    onSettingsChange({ safetyKg: value });
  const reason =
  run && today && run.forecastEnd <= today
    ? 'The saved forecast has expired. Import recent sales and generate a new forecast for current planning.'
    : replenishmentReadiness(run, stock, asOf);

  if (reason) {
    return <p className="recommendation-callout">{reason}</p>;
  }

// Order-Up-To Inventory Model
  // DEFENSE: DEFAULT REPLENISHMENT MODEL SETTINGS
// Lead time = 0 days.
// Review period = selected 7, 14, or 28 days.
// Safety stock = user-defined, initially zero.
// Minimum stock = 0 kg.
// Supplier order increment = 1 kg.
// Confirmed incoming stock = 0 kg.
// Reserved stock = 0 kg.
// Storage capacity is unspecified by default.
//
// These settings simplify the general Order-Up-To model:
// Q = ceil(max(0, D_H + SS - I)).
  const inputs = {
    leadDays: '0',
    reviewDays: coverageDays,
    safetyKg: safetyKg,
    minimumKg: '0',
    incrementKg: '1',
    incomingKg: '0',
    reservedKg: '0',
    capacityKg: '',
  };

// Order-Up-To Inventory Model
  // DEFENSE: PRESCRIPTIVE ANALYTICS EXECUTION
// Passes the saved forecast, current inventory,
// inventory reference date, and planning parameters
// to the actual replenishment computation function.
// The mathematical calculation is implemented in
// src/data/recommendationData.js.
// This component presents the calculated recommendation.
  const result = calculateReplenishment(
    run,
    stock,
    asOf,
    inputs
  );

  return (
    <div className="planning-form">
      <p>
        Suggested replenishment is automatically calculated
        using available stock and forecasted demand.
      </p>

      <div className="planning-fields">
        <label>
          Replenishment coverage
          <select
            value={coverageDays}
            onChange={event =>
              setCoverageDays(event.target.value)
            }
          >
            <option value="7">Next 7 days</option>
            <option value="14">Next 14 days</option>
            <option value="28">Next 28 days</option>
          </select>
        </label>
      </div>

      {result.ready ? (
        <div
            className={`planning-result ${
              result.orderKg > 0
                ? 'needs-restock'
                : 'has-sufficient-stock'
            }`}
            role="status"
          >
          <span
            className={`restock-status ${
              result.orderKg > 0
                ? 'restock-needed'
                : 'stock-sufficient'
            }`}
          >
            {result.orderKg > 0
              ? 'Restock needed'
              : 'Sufficient stock'}
          </span>

          <strong>
            {kg(result.orderKg)} kg suggested restock
          </strong>

          <p>
            Coverage: {result.coverageStart} –{' '}
            {result.coverageEnd} ({result.days} days)
          </p>

          <dl>
            <div>
              <dt>Expected demand</dt>
              <dd>{kg(result.demandKg)} kg</dd>
            </div>

            <div>
              <dt>Available stock</dt>
              <dd>{kg(stock.kg)} kg</dd>
            </div>

            <div>
              <dt>Safety stock</dt>
              <dd>{kg(safetyKg)} kg</dd>
            </div>

            <div>
              <dt>Target stock</dt>
              <dd>{kg(result.targetKg)} kg</dd>
            </div>

            <div>
  <dt>
    {result.orderKg > 0
      ? 'Inventory shortfall'
      : 'Stock above target'}
  </dt>

  <dd>
    {kg(Math.abs(result.targetKg - stock.kg))} kg
  </dd>
</div>
          </dl>

          {result.warning && (
            <p className="recommendation-warning">
              {result.warning}
            </p>
          )}

<div className="recommendation-explanation">
  <h4>
    Why is the suggested restock {kg(result.orderKg)} kg?
  </h4>

  {result.orderKg > 0 ? (
    <p>
      The expected demand for the next {result.days} days
      is {kg(result.demandKg)} kg, while the available
      stock is {kg(stock.kg)} kg.

      Including {kg(safetyKg)} kg of safety stock,
      the target inventory is {kg(result.targetKg)} kg.

      This results in an inventory shortfall of{' '}
      <b>{kg(result.targetKg - stock.kg)} kg</b>.

      Therefore, the system recommends replenishing{' '}
      <b>{kg(result.orderKg)} kg</b>, rounded upward
      to the next whole kilogram.
    </p>
  ) : (
    <p>
      The expected demand for the next {result.days} days
      is {kg(result.demandKg)} kg, while the available
      stock is {kg(stock.kg)} kg.

      Including {kg(safetyKg)} kg of safety stock,
      the target inventory is {kg(result.targetKg)} kg.

      The available inventory meets the target,
      with <b>{kg(stock.kg - result.targetKg)} kg</b>{' '}
      above the required stock level.

      Therefore, the system recommends{' '}
      <b>0 kg of additional inventory</b> for this
      coverage period.
    </p>
  )}

  <p>
    A recommendation of 0 kg does not mean that
    there is no expected demand. It means that
    existing inventory is sufficient to meet the
    forecasted requirement.
  </p>
</div>
        </div>
      ) : (
        <p
          className="recommendation-callout"
          role="alert"
        >
          {result.reason}
        </p>
      )}

      <details className="replenishment-settings">
        <summary>Optional planning settings</summary>

        <div className="planning-fields">
          <label>
            Additional safety stock (kg)
            <input
              type="number"
              min="0"
              max="99999999.999"
              step="0.001"
              value={safetyKg}
              onChange={event => {
                const value = event.target.value;

                if (value === '') {
                  setSafetyKg('0');
                } else if (
                  Number.isFinite(Number(value)) &&
                  Number(value) >= 0 &&
                  Number(value) <= 99999999.999
                ) {
                  setSafetyKg(value);
                }
              }}
            />
          </label>
        </div>

        <p className="recommendation-hint">
          Safety stock is an optional inventory buffer.
          Leave it at zero if no additional buffer is
          required.
        </p>
      </details>

      <p className="recommendation-hint">
        Suggestions update automatically when planning
        settings change. The coverage period begins after
        the verified stock date. This suggestion does not
        account for supplier delivery delays, pending
        deliveries, reservations, or storage limits.
        Review the quantity before ordering. No order is
        placed automatically.
      </p>
    </div>
  );
}


function ProductReport({
  item,
  stock,
  range,
  asOf,
  inventoryAvailable,
  today,
  settings,
  onSettingsChange
}) {
  const run = item.run;
  const demand = forecastDemand(run, range);
  return <section
  id={`recommendation-${item.product}`}
  className="report-panel recommendation-product-report quick-link-section"
>
  <header><h2>{item.label}</h2><span className={`forecast-badge ${!run || run.stale || run.forecastEnd <= asOf ? 'needs-review' : ''}`}>{!run ? 'Forecast needed' : run.stale ? 'Forecast needs regeneration' : run.forecastEnd <= asOf ? 'Historical forecast' : 'Saved forecast'}</span></header><div className="recommendation-summary"><article><h3>Available stock</h3><strong>{stock?.complete && stock.kg !== null ? `${kg(stock.kg)} kg` : 'Unknown'}</strong><p>Closing balance as of {asOf || '—'}.</p>{stock?.count && <p>Physical count: {kg(stock.count.kg)} kg on {stock.count.date}.</p>}<p>{inventoryAvailable ? stock?.reason || 'Stock count needed.' : 'Inventory could not be loaded. Refresh the page.'}</p></article><article><h3>Forecast demand in selected range</h3><strong>{demand.kg === null ? 'Unavailable' : `${kg(demand.kg)} kg`}</strong><p>{range.start} – {range.end}</p>{demand.days > 0 && <p>{demand.days} saved forecast day(s) in this range.</p>}{run && <><p>Full forecast: {run.forecastStart} – {run.forecastEnd}</p><p>Sales used through {run.trainingEnd}. Model: {modelLabel(run.model)}.</p></>}{!run && <p>{item.reason || 'Generate the forecast on the Dashboard.'}</p>}{run?.stale && <p className="recommendation-warning">Historical result only: sales have changed since it was generated.</p>}{run && run.forecastEnd <= asOf && <p className="recommendation-warning">This forecast covers past dates. Import recent sales and regenerate it for current planning.</p>}</article></div><h3 className="planning-heading">Replenishment Recommendation</h3>
<InterpretationGuide
  title="Understanding replenishment recommendations"
  purpose="Determine additional stock requirements based on estimated demand and available inventory."
>
  <p>
    The recommended replenishment quantity is
    calculated using forecasted demand for the
    selected coverage period, available inventory,
    and the specified safety stock.
  </p>

  <p>
    A recommendation of zero indicates that
    available inventory is sufficient to cover the
    estimated requirement under the selected inputs.
  </p>

  <p>
    A positive recommendation indicates an estimated
    inventory shortage. The suggested replenishment
    quantity is rounded upward to the configured
    ordering increment.
  </p>

  <p>
    Consider forecast uncertainty, supplier
    availability, product shelf life, and storage
    capacity before making a purchasing decision.
  </p>
</InterpretationGuide>
{inventoryAvailable ? <PlanningForm key={`${run?.runId}-${stock?.count?.id}-${stock?.kg}-${stock?.complete}-${asOf}`} run={run} stock={stock} asOf={asOf}
today={today}
settings={settings}
onSettingsChange={onSettingsChange}
/> : <p className="recommendation-callout">Inventory could not be verified. Restock calculation is unavailable.</p>}{run && demand.days > 0 && <details className="daily-forecast"><summary>View daily forecast</summary><div className="forecast-table-wrap"><table><thead><tr><th>Date</th><th>Forecast (kg)</th></tr></thead><tbody>{run.values.filter(value => value.date >= range.start && value.date <= range.end).map(value => <tr key={value.date}><td>{value.date}</td><td>{kg(value.quantityKg)}</td></tr>)}</tbody></table></div></details>}</section>;
}

export default function RecommendationPage() {
  const { onLogout } = useOutletContext();
  const [data, setData] = useState(null);
  const [product, setProduct] = useState('all');
  const [range, setRange] = useState(null);
  const [revision, setRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(true);
  const [error, setError] = useState('');
  const [planningSettings, setPlanningSettings] =
  useState({});

function updatePlanningSettings(productCode, changes) {
  setPlanningSettings(previous => ({
    ...previous,

    [productCode]: {
      coverageDays: '7',
      safetyKg: '0',
      ...previous[productCode],
      ...changes
    }
  }));
}
  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true);
    setData(null);
    setError('');
    loadRecommendationData(controller.signal, product).then(setData).catch(failure => { if (failure.name !== 'AbortError') setError(failure.message); }).finally(() => { if (!controller.signal.aborted) setRefreshing(false); });
    return () => controller.abort();
  }, [revision, product]);
  const products = data?.forecasts?.products.map(item => ({ id: item.product, label: item.label })) || data?.inventory?.products || [];
  const effectiveRange = range || forecastRange(data);
const asOf =
  data?.inventory?.range.end ||
  data?.forecasts?.today ||
  '';

const inventoryToday = data?.inventory?.today || '';

const inventoryAvailable = Boolean(
  data?.inventory?.schemaReady &&
  asOf &&
  inventoryToday &&
  asOf <= inventoryToday &&
  (
    !data.forecasts ||
    data.forecasts.today === inventoryToday
  )
);
  const selected = (data?.forecasts?.products || products.map(item => ({ product: item.id, label: item.label, run: null }))).filter(item => product === 'all' || product === item.product);
  return <div className="weekly-report recommendation-page">{!refreshing && data && selected.length > 0 && (

  <PrintableRecommendationReport
    products={products}
    range={effectiveRange}
    product={product}
    asOf={asOf}
    today={inventoryToday}
  >

    {selected.map(item => {

      const stock = data.inventory?.balances.find(
        row => row.id === item.product
      );

      const settings =
        planningSettings[item.product] || {
          coverageDays: '7',
          safetyKg: '0'
        };

      const reason = !inventoryAvailable
        ? 'Inventory could not be verified.'
        : item.run &&
          inventoryToday &&
          item.run.forecastEnd <= inventoryToday
          ? 'The saved forecast has expired.'
          : replenishmentReadiness(
              item.run,
              stock,
              asOf
            );

      const result = reason
        ? { ready: false, reason }
        : calculateReplenishment(
            item.run,
            stock,
            asOf,
            {
              leadDays: '0',
              reviewDays: settings.coverageDays,
              safetyKg: settings.safetyKg,
              minimumKg: '0',
              incrementKg: '1',
              incomingKg: '0',
              reservedKg: '0',
              capacityKg: ''
            }
          );

      return (
        <PrintableRecommendationSection
          key={item.product}
          label={item.label}
          result={result}
          stock={stock}
          asOf={asOf}
        />
      );

    })}

  </PrintableRecommendationReport>

)}<ReportToolbar title="Recommendation Report" products={products} product={product} onProduct={setProduct} range={effectiveRange} onRange={setRange} onRefresh={() => setRevision(value => value + 1)} refreshing={refreshing} onLogout={onLogout} refreshLabel="Refresh recommendations"/>
  {selected.length > 0 && (
  <SectionNavigation
    sections={selected.map(item => ({
      id: `recommendation-${item.product}`,
      label: `${item.label} Recommendation`
    }))}
  />
)}<p className="report-status" role="status">{refreshing ? 'Loading saved forecasts and stock…' : 'Restock suggestions are automatically calculated from verified inventory and forecasted demand.'}</p>{inventoryAvailable &&
  asOf < inventoryToday && (
    <p className="recommendation-callout">
      Historical planning assessment based on the
      closing stock as of {asOf}. The displayed stock
      may not reflect subsequent transactions.
      Verify current inventory and regenerate forecasts
      before placing an order.
    </p>
)}

<nav
  className="recommendation-links"
  aria-label="Recommendation actions"
>
  <Link to="/stocks">Record or verify stock</Link>
  <Link to="/import">Import recent sales</Link>
  <Link to="/dashboard">Generate forecasts</Link>
</nav>

{error && (
  <p className="recommendation-callout" role="alert">
    {error}
  </p>
)}

{data?.errors.map((message, index) => (
  <p
    key={index}
    className="recommendation-callout"
    role="alert"
  >
    {message}
  </p>
))}

{data?.inventory && !data.inventory.schemaReady && (
  <p className="recommendation-callout">
    Complete the stock database update before
    calculating replenishment.
  </p>
)}

{selected.map(item => (
  <ProductReport
    key={item.product}
    item={item}
    stock={data?.inventory?.balances.find(
      row => row.id === item.product
    )}
    range={effectiveRange}
    asOf={asOf}
    inventoryAvailable={inventoryAvailable}
    today={inventoryToday}
    settings={planningSettings[item.product]}
    onSettingsChange={changes =>
      updatePlanningSettings(item.product, changes)
    }
  />
))}

{!refreshing && !selected.length && (
  <section className="report-panel recommendation-product-report">
    <p>
      No product forecasts are available.
      Check the server connection and generate
      forecasts on the Dashboard.
    </p>
  </section>
)}

</div>;}
