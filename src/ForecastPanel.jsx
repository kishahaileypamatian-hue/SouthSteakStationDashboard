import ForecastComputations from './ForecastComputations';
import { useEffect, useState, useRef } from 'react';
import { generateForecasts, loadForecasts } from './data/forecastData';
import './forecast.css';

const quantity = value => Number(value).toLocaleString('en-PH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3
});

const wholePacks = value => Number(value).toLocaleString('en-PH', {
  maximumFractionDigits: 0
});

const percentage = value =>
  value === null || value === undefined
    ? 'N/A'
    : `${Number(value).toFixed(2)}%`;

const metric = value =>
  value === null || value === undefined
    ? 'N/A'
    : Number(value).toFixed(3);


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

function ModelComparison({ run, latestSaleDate }) {
  const dialogRef = useRef(null);
  const [showAll, setShowAll] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');

  const candidates = Object.entries(run.candidates ?? {})
    .filter(([, candidate]) =>
      candidate.selection?.horizon_wape_percent != null
    )
    .map(([key, candidate]) => ({
      ...candidate,
      key
    }))
    .sort((a, b) =>
      a.selection.horizon_wape_percent -
      b.selection.horizon_wape_percent ||
      a.selection.mae - b.selection.mae
    );

  const bestPerModel = candidates.filter(
    (candidate, index, array) =>
      array.findIndex(item =>
        item.model === candidate.model
      ) === index
  );

  const rows = showAll ? candidates : bestPerModel;

  const winner = candidates.find(
    candidate => candidate.key === run.selectedCandidate
  );

  const percent = value =>
    value == null ? 'N/A' : `${Number(value).toFixed(2)}%`;

  const decimal = value =>
    value == null ? 'N/A' : Number(value).toFixed(3);

  return (
    <>
      <button
        type="button"
        className="forecast-comparison-button"
        onClick={() => dialogRef.current?.showModal()}
      >
        View Forecast Details
      </button>

      <dialog
        ref={dialogRef}
        className="forecast-comparison-modal"
        aria-label="Forecast Details"
        onClick={event => {
          if (event.target === event.currentTarget) {
            dialogRef.current?.close();
          }
        }}
      >
        <div className="forecast-comparison-content">

          <div className="forecast-comparison-header">
            <div>
              <h2>Forecast Details</h2>
              <p>{run.label}</p>
            </div>

            <button
              type="button"
              aria-label="Close forecast details"
              className="forecast-comparison-close"
              onClick={() => dialogRef.current?.close()}
            >
              ×
            </button>
          </div>

<div className="forecast-detail-tabs">
{[
  ['overview', 'Overview'],
  ['evaluation', 'Evaluation Results'],
  ['comparison', 'Model Comparison'],
  ['daily', 'Daily Expected Demand'],
  ['computations', 'Model Computations'],
].map(([id, label]) => (
    <button
      key={id}
      type="button"
      className={activeTab === id ? 'active' : ''}
      aria-pressed={activeTab === id}
      onClick={() => setActiveTab(id)}
    >
      {label}
    </button>
  ))}
</div>

{activeTab === 'overview' && (
  <div className="forecast-detail-section">
    <h3>Forecast Overview</h3>

    <dl className="forecast-detail-list">
      <div>
        <dt>Chosen forecasting model</dt>
        <dd>{modelLabel(run.model)}</dd>
      </div>

      <div>
        <dt>Forecast period</dt>
        <dd>{run.forecastStart} – {run.forecastEnd}</dd>
      </div>

      <div>
        <dt>Forecasted demand</dt>
        <dd>
          {wholePacks(
            run.recommendedDemandPacks ??
            Math.round(run.totalQuantityKg)
          )} packs
        </dd>
      </div>

      <div>
        <dt>Unrounded expected demand</dt>
        <dd>{quantity(run.totalQuantityKg)} packs</dd>
      </div>

      <div>
        <dt>Latest recorded sale</dt>
        <dd>{latestSaleDate ?? 'N/A'}</dd>
      </div>

      <div>
        <dt>Selected training/scaling window</dt>
        <dd>
          {run.selectedTrainingWindowDays != null
            ? `${run.selectedTrainingWindowDays} days`
            : 'N/A'}
        </dd>
      </div>

      <div>
        <dt>Training history</dt>
        <dd>{run.trainingStart} – {run.trainingEnd}</dd>
      </div>

      <div>
        <dt>Available historical data</dt>
        <dd>{run.consecutiveDays} consecutive days</dd>
      </div>

      <div>
        <dt>Model selection period</dt>
        <dd>
          {run.selectionStart ?? run.validationStart}
          {' – '}
          {run.selectionEnd ?? run.validationEnd}
        </dd>
      </div>

      <div>
        <dt>Retrospective testing period</dt>
        <dd>{run.testPeriod ?? 'N/A'}</dd>
      </div>
    </dl>

    {run.discardedRecords > 0 && (
      <p className="forecast-note">
        {run.discardedRecords} earlier records excluded
        because of gaps or non-observed quantities.
      </p>
    )}

    <p className="forecast-note">
      Decimal values represent statistical expected
      demand. The total forecast is rounded to whole
      packs for inventory planning.
    </p>
  </div>
)}

{activeTab === 'daily' && (
  <div className="forecast-detail-section">
    <h3>Daily Expected Demand</h3>

    <p className="forecast-note">
      Forecast period: {run.forecastStart} – {run.forecastEnd}
    </p>

    <div className="forecast-detail-table">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Expected Demand (kg)</th>
          </tr>
        </thead>

        <tbody>
          {run.values.map(value => (
            <tr key={value.date}>
              <td>{value.date}</td>
              <td>{quantity(value.quantityKg)}</td>
            </tr>
          ))}
        </tbody>

        <tfoot>
          <tr>
            <th>Total Expected Demand</th>
            <th>{quantity(run.totalQuantityKg)} kg</th>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>
)}


    {activeTab === 'evaluation' && (
      <div className="forecast-detail-section">
        <h3>Retrospective Evaluation Results</h3>

        <p className="forecast-note">
          Testing period: {run.testPeriod ?? 'N/A'}
        </p>

        <p className="forecast-note">
          Selected model: {modelLabel(run.model)}
        </p>

        {run.metrics ? (
          <div className="forecast-detail-table">
            <table>
              <thead>
                <tr>
                  <th>Evaluation Metric</th>
                  <th>Result</th>
                </tr>
              </thead>

              <tbody>
                <tr>
                  <td>28-Day Total WAPE</td>
                  <td>
                    <strong>
                      {percentage(
                        run.metrics.horizon_wape_percent
                      )}
                    </strong>
                  </td>
                </tr>

                <tr>
                  <td>Daily MAE</td>
                  <td>{metric(run.metrics.mae)} packs</td>
                </tr>

                <tr>
                  <td>Daily RMSE</td>
                  <td>{metric(run.metrics.rmse)} packs</td>
                </tr>

                <tr>
                  <td>Daily MAPE</td>
                  <td>
                    {percentage(run.metrics.mape_percent)}
                  </td>
                </tr>

                <tr>
                  <td>Daily WAPE</td>
                  <td>
                    {percentage(run.metrics.wape_percent)}
                  </td>
                </tr>

                <tr>
                  <td>Forecast Bias</td>
                  <td>
                    {percentage(run.metrics.bias_percent)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p>No retrospective evaluation results available.</p>
        )}

        <p className="forecast-note">
          Lower error values indicate better forecasting
          performance. Model selection prioritizes 28-day
          total validation WAPE. Positive bias indicates
          overforecasting, while negative bias indicates
          underforecasting. Bias closer to zero is preferred.
          MAPE excludes zero-demand observations.
        </p>
      </div>
    )}

    {activeTab === 'comparison' && (
      <>
        <h3>Forecasting Model Comparison</h3>

        {!candidates.length && (
          <p>No saved model comparison results available.</p>
        )}

          <p className="forecast-note">
            Validation period: {run.selectionStart ?? 'N/A'}
            {' – '}
            {run.selectionEnd ?? 'N/A'}
          </p>

          <p className="forecast-note">
            {bestPerModel.length} algorithms ·
            {' '}{candidates.length} eligible configurations ·
            {' '}{winner?.selection?.period_count ?? 'N/A'}
            {' '}forecast origins
          </p>

          {winner && (
            <div className="forecast-comparison-winner">
              <span>Selected forecasting model</span>

              <h3>{modelLabel(winner.model)}</h3>

              <strong>
                {percent(
                  winner.selection.horizon_wape_percent
                )}
              </strong>

              <p>28-day total validation WAPE</p>

              <p>
                Selected window:
                {' '}
                {winner.training_window_days != null
                  ? `${winner.training_window_days} days`
                  : 'Fixed seasonal lag'}
              </p>
            </div>
          )}

          <div className="forecast-comparison-controls">
            <label>
              <input
                type="checkbox"
                checked={showAll}
                onChange={event =>
                  setShowAll(event.target.checked)
                }
              />
              Show all training-window configurations
            </label>
          </div>

          <div className="forecast-comparison-table">
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Forecasting Model</th>
                  <th>Window</th>
                  <th>28-Day WAPE</th>
                  <th>Daily WAPE</th>
                  <th>Daily MAE</th>
                  <th>Daily RMSE</th>
                  <th>Bias</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((candidate, index) => {
                  const selected =
                    candidate.key === run.selectedCandidate;

                  return (
                    <tr
                      key={candidate.key}
                      className={
                        selected
                          ? 'forecast-selected-model'
                          : ''
                      }
                    >
                      <td>{index + 1}</td>

                      <td>
                        {modelLabel(candidate.model)}

                        {selected && (
                          <span className="forecast-selected-label">
                            Selected
                          </span>
                        )}
                      </td>

                      <td>
                        {candidate.training_window_days != null
                          ? `${candidate.training_window_days} days`
                          : '7-day lag'}
                      </td>

                      <td>
                        {percent(
                          candidate.selection.horizon_wape_percent
                        )}
                      </td>

                      <td>
                        {percent(
                          candidate.selection.wape_percent
                        )}
                      </td>

                      <td>
                        {decimal(candidate.selection.mae)}
                      </td>

                      <td>
                        {decimal(candidate.selection.rmse)}
                      </td>

                      <td>
                        {percent(
                          candidate.selection.bias_percent
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="forecast-note">
            Models are ranked by 28-day total validation WAPE.
            Lower error values indicate better forecasting
            performance. Daily MAE is used as a secondary
            ranking criterion.
          </p>

          <p className="forecast-note">
            These are validation results, not retrospective
            testing results. The annual seasonal model uses
            a scaling window rather than a regression
            training window.
          </p>
  </>
)}


      {activeTab === 'computations' && (
        <ForecastComputations run={run} />
      )}

      
          <div className="forecast-comparison-footer">
            <button
              type="button"
              className="forecast-comparison-button"
              onClick={() => dialogRef.current?.close()}
            >
              Close
            </button>
          </div>

        </div>
      </dialog>
    </>
  );
}


export default function ForecastPanel({ product, onShowForecast }) {
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    loadForecasts(controller.signal).then(value => {
      if (!controller.signal.aborted) { setData(value); setError(''); }
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [reload]);

  const selected = data?.products.filter(item => product === 'all' || item.product === product) || [];
  const runs = selected.filter(item => item.run && !item.run.stale).map(item => item.run);
  const ready = data?.schemaReady && selected.length > 0 && selected.every(item => item.eligible);

  async function generate() {
    setGenerating(true);
    setError('');
    setNotice('');
    try {
      const result = await generateForecasts(product);
      setNotice(result.message);
      setReload(value => value + 1);
      onShowForecast(result.runs);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setGenerating(false);
    }
  }

  return <section className="forecast-panel" aria-label="Demand forecasting">
    <div className="forecast-heading"><div><h2>{data?.horizonDays ?? 28}-Day Demand Forecast</h2>
    <p>
  Forecasts expected demand using historical sales and
  the best-performing model based on 28-day validation WAPE.
</p>
    </div><div className="forecast-actions">
      {data?.canGenerate && <button type="button" className="forecast-generate" disabled={!ready || loading || generating} onClick={generate}>{generating ? 'Evaluating models…' : 'Generate Forecast'}</button>}
      <button type="button" disabled={!runs.length || generating || loading} onClick={() => onShowForecast(runs)}>Show Forecast on Chart</button>
    </div></div>
    {loading && <p role="status">Loading forecast status…</p>}
    {notice && <p className="forecast-notice" role="status">{notice}</p>}
    {error && <p className="forecast-error" role="alert">{error}</p>}
    {data && !data.schemaReady && <p className="forecast-warning">Forecasting setup is pending. Apply the supplied SQL update to your existing database, then refresh this section.</p>}
    {data && !data.canGenerate && <p>Only the owner can generate forecasts. Staff can view saved results.</p>}
    {selected.map(item => (
      <article
        key={item.product}
        className="forecast-product"
      >
        <div className="forecast-product-row">
          <h3>{item.label}</h3>

          {item.run && !item.run.stale && (
            <ModelComparison
              key={item.run.runId}
              run={item.run}
              latestSaleDate={item.latestSaleDate}
            />
          )}
        </div>

        {!item.eligible && (
          <p className="forecast-warning">
            {item.reason}
          </p>
        )}

        {!item.run && item.latestSaleDate && (
          <p>
            Latest recorded sale:{' '}
            <strong>{item.latestSaleDate}</strong>
          </p>
        )}

        {!item.run && (
          <p>No forecast saved for this product.</p>
        )}

        {item.run?.stale && (
          <p className="forecast-warning">
            Sales have changed since this forecast was
            generated. Generate a new forecast before
            using it.
          </p>
        )}

        {item.run && !item.run.stale && item.run.historical && (
          <p className="forecast-warning">
            Historical forecast: {item.run.forecastStart}
            {' – '}
            {item.run.forecastEnd}.
            Import recent sales to forecast current demand.
          </p>
        )}
      </article>
    ))}
  </section>;
}