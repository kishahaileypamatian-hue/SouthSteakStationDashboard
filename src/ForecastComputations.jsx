import { useEffect, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

const names = {
  seasonal_naive_7: 'Weekly Seasonal Naive',
  recent_mean: 'Recent Mean',
  annual_scaled: 'Trend-Adjusted Annual Seasonal',
  linear_regression: 'Ridge-Regularized Multiple Linear Regression',
  croston: 'Croston',
  sba: 'Syntetos-Boylan Approximation (SBA)',
  tsb: 'Teunter-Syntetos-Babai (TSB)',
  holt_winters_7: 'Weekly Holt-Winters',
  holt_winters_365: 'Annual Holt-Winters'
};

const featureNames = {
  intercept: 'Intercept (constant 1)',
  time_years: 'Time index in years',
  tuesday: 'Tuesday indicator', wednesday: 'Wednesday indicator',
  thursday: 'Thursday indicator', friday: 'Friday indicator',
  saturday: 'Saturday indicator', sunday: 'Sunday indicator',
  annual_sin: 'Annual sine', annual_cos: 'Annual cosine',
  semiannual_sin: 'Semiannual sine', semiannual_cos: 'Semiannual cosine',
  is_december: 'December indicator', december_20_28: 'December 20–28 indicator',
  december_29_31: 'December 29–31 indicator', lag_7: 'Sales 7 days earlier',
  lag_14: 'Sales 14 days earlier', lag_28: 'Sales 28 days earlier',
  mean_previous_7: 'Previous 7-day mean', mean_previous_28: 'Previous 28-day mean'
};

const display = value => value == null ? 'N/A' :
  typeof value === 'object' ? JSON.stringify(value) : String(value);
const kg = value => value == null ? 'N/A' : Number(value).toFixed(3);
const pct = value => value == null ? 'N/A' : `${Number(value).toFixed(2)}%`;


// Presentation only: retain every original API value and equation.
const formulas = {
  seasonal_naive_7: String.raw`\hat y_t=y_{t-7}`,
  recent_mean: String.raw`\hat y=\frac{R}{n}`,
  annual_scaled: String.raw`k=\frac{R}{P},\qquad \hat y_t=\begin{cases}\max(0,kA_t)&\text{if the annual reference is valid}\\ R/n&\text{otherwise}\end{cases}`,
  linear_regression: String.raw`\hat y_t=\max\left(0,\beta_0+\sum_{j=1}^{19}\beta_j\frac{x_{j,t}-\mu_j}{\sigma_j}\right)`,
  croston: String.raw`\hat y=\frac{z}{p}`,
  sba: String.raw`\hat y=\left(1-\frac{\alpha}{2}\right)\frac{z}{p}`,
  tsb: String.raw`\hat y=pz`,
  holt_winters_7: String.raw`\hat y_{t+h}=\max(0,L+hB+S_h)`,
  holt_winters_365: String.raw`\hat y_{t+h}=\max(0,L+hB+S_h)`
};
const symbolLabels = {
  y_hat: 'ŷ', 'y(t-7)': 'yₜ₋₇', A_t: 'Aₜ', S_h: 'Sₕ', q_t: 'qₜ',
  beta_0: 'β₀', beta_j: 'βⱼ', x_j: 'xⱼ', mu_j: 'μⱼ', sigma_j: 'σⱼ',
  x_standardized: 'x′ⱼ', lambda: 'λ', alpha: 'α', beta: 'β', gamma: 'γ',
  m: 'm', h: 'h', t: 't', j: 'j', R: 'R', P: 'P', n: 'n', k: 'k',
  L: 'L', B: 'B', z: 'z', p: 'p'
};
const parameterLabels = {
  ...symbolLabels, rank: 'Matrix rank', training_examples: 'Training observations',
  ridge_penalty_per_observation: 'Ridge penalty per observation (λ)',
  mean: 'Mean daily demand', fallback_mean: 'Fallback mean',
  days_since_last_demand: 'Days since last demand', last_observed_q: 'Last observed interval (q)',
  sba_correction: 'SBA correction factor', initial_level: 'Initial level',
  initial_trend: 'Initial trend', initial_seasons: 'Initial seasonal states',
  final_seasons: 'Final seasonal states', zero_demand_shortcut: 'All-zero demand shortcut'
};
const subscript = value => String(value).replace(/[0-9]/g, d => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]);
const friendly = key => parameterLabels[key] || key.replaceAll('_', ' ');
function shortNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return display(value);
  if (value !== 0 && (Math.abs(value) < 0.000001 || Math.abs(value) >= 1e9)) return value.toExponential(6);
  return value.toFixed(6).replace(/\.?0+$/, '');
}
function Numeric({ value }) {
  return <span className="fc-number" title={display(value)}>{shortNumber(value)}</span>;
}
// Only format mathematical expressions composed of known API tokens.
// The exact original is retained below each formatted expression.
function expressionLatex(value) {
  if (typeof value !== 'string') return null;
  const token = /\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*|[()+*/=,\-]/gy;
  const aliases = { y_hat: '\\hat y', max: '\\max', A_t: 'A_t', S_h: 'S_h', alpha: '\\alpha', beta: '\\beta', gamma: '\\gamma', beta_0: '\\beta_0', beta_j: '\\beta_j', x_j: 'x_j', mu_j: '\\mu_j', sigma_j: '\\sigma_j', lambda: '\\lambda', x_standardized: "x'_j" };
  const lines = [];
  let line = '', depth = 0, pos = 0, terms = 0;
  while (pos < value.length) {
    token.lastIndex = pos;
    const match = token.exec(value);
    if (!match) return null;
    const t = match[0]; pos = token.lastIndex;
    if (/^\s+$/.test(t)) continue;
    let latex = t;
    if (/^(?:\d|\.)/.test(t)) {
      const n = Number(t);
      if (!Number.isFinite(n)) return null;
      latex = shortNumber(n).replace(/e([+-]?\d+)$/, (_, exp) => `\\times10^{${Number(exp)}}`);
    } else if (/^x_standardized_\d+$/.test(t)) {
      latex = `x'_{${t.split('_').at(-1)}}`;
    } else if (Object.hasOwn(aliases,t)) latex = aliases[t];
    else if (/^[A-Za-z_]/.test(t) && !/^[A-Za-z]$/.test(t)) return null;
    else if (t === '*') latex = '\\times ';
    else if (t === '/') latex = '\\div ';
    if (t === '(') depth++;
    if (t === ')') depth--;
    // Break long regression sums at safe term boundaries.
    if (t === '+' && depth <= 1 && ++terms % 2 === 0) {
      lines.push(line); line = '';
    }
    line += latex + ' ';
  }
  if (depth !== 0) return null;
  lines.push(line);
  return lines.length > 1 ? '\\begin{aligned}' + lines.map((l,i) => (i ? '&\\quad ' : '&') + l).join('\\\\') + '\\end{aligned}' : lines[0];
}
function MathView({ latex, original, compact = false }) {
  if (!latex) return <div className="fc-equation">{display(original)}</div>;
  let html;
  try { html = katex.renderToString(latex, { displayMode: !compact, throwOnError: true, trust: false }); }
  catch { return <div className="fc-equation">{display(original)}</div>; }
  return <div className={compact ? 'fc-math fc-math-compact' : 'fc-math fc-equation'}>
    <div className="fc-math-scroll" dangerouslySetInnerHTML={{ __html: html }}/>
    {original != null && <details className="fc-original"><summary>View original computation</summary><pre>{display(original)}</pre></details>}
  </div>;
}
function FittedEquation({ id, model }) {
  const p = model.fitted_parameters || {};
  let latex = expressionLatex(model.fitted_equation);
  if (id === 'seasonal_naive_7') latex = formulas[id];
  if (id === 'annual_scaled' && typeof p.k === 'number' && typeof p.fallback_mean === 'number') {
    latex = String.raw`\hat y_t=\begin{cases}\max(0,${shortNumber(p.k)}A_t)&\text{valid annual reference}\\ ${shortNumber(p.fallback_mean)}&\text{otherwise}\end{cases}`;
  }
  if (id === 'recent_mean' && typeof p.R === 'number' && typeof p.n === 'number') latex = String.raw`\hat y=\frac{${p.R}}{${p.n}}`;
  if (id === 'linear_regression' && Array.isArray(p.coefficients)) {
    const terms = p.coefficients.slice(1).map((b,i) => `${b < 0 ? '-' : '+'}${shortNumber(Math.abs(b))}x'_{${i+1}}`);
    const lines = [`&\\hat y_t=\\max(0,${shortNumber(p.coefficients[0])}${terms.slice(0,2).join('')}`];
    for (let i=2;i<terms.length;i+=3) lines.push('&\\quad '+terms.slice(i,i+3).join(''));
    lines[lines.length-1] += ')';
    latex = '\\begin{aligned}'+lines.join('\\\\')+'\\end{aligned}';
  }
  return <MathView latex={latex} original={model.fitted_equation || model.formula}/>;
}

function Table({ headers, rows }) {
  return <div className="fc-table"><table>
    <thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) =>
      <td key={j}>{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Parameters({ title, values, skip = [] }) {
  const entries = Object.entries(values || {}).filter(([k]) => !skip.includes(k));
  if (!entries.length) return null;
  return <>
    <h4>{title}</h4>
    <Table headers={['Parameter', 'Numerical value']} rows={entries.map(([key, value]) => [friendly(key),
      Array.isArray(value) ? <details><summary>{value.length} values — view all</summary>
        <Table headers={['Index', 'Value']} rows={value.map((v, i) => [i + 1, <Numeric value={v}/>])}/>
      </details> : <Numeric value={value}/>
    ])}/>
  </>;
}

function RegressionTerms({ terms }) {
  return <Table headers={['j / Feature', 'β (coefficient)', 'x (input)', 'μ (mean)', 'σ (scale)', "x′ (standardized)", 'β × x′']}
    rows={terms.map(t => [`${t.j}: ${featureNames[t.feature] || t.feature}`, <Numeric value={t.beta}/>, <Numeric value={t.x}/>, <Numeric value={t.mu}/>, <Numeric value={t.sigma}/>, <Numeric value={t.x_standardized}/>, <Numeric value={t.contribution}/>])}/>;
}

function ModelReport({ id, model, expanded, onToggle }) {
  const daily = model.daily || [];
  const coefficients = model.fitted_parameters?.coefficients;
  const symbols = Object.entries(model.symbols || {});
  return <details className="fc-model" open={expanded} onToggle={e => onToggle(id, e.currentTarget.open)}>
    <summary><strong>{names[id] || id}</strong>{model.selected_for_dashboard && <span className="fc-selected">Selected model</span>}
      <span className="fc-total">{kg(model.total_rounded_prediction_kg)} kg</span>
    </summary>
    <div className="fc-content">
      <Table headers={['Run information', 'Value']} rows={[
        ['Candidate', display(model.candidate)],
        ['Training history', `${display(model.training_start)} – ${display(model.training_end)}`],
        ['Training / scaling window', model.training_window_days == null ? 'Not applicable' : `${model.training_window_days} days`],
        ['28-day validation WAPE', pct(model.validation_horizon_wape_percent)],
        ['Validation MAE (kg)', kg(model.validation_mae)]
      ]}/>
      <h4>General mathematical formula</h4><MathView latex={model.zero_demand_shortcut || model.fitted_parameters?.zero_demand_shortcut ? null : formulas[id]} original={model.formula}/>
      <h4>Mathematical symbols</h4>
      <Table headers={['Symbol', 'Definition']} rows={symbols.filter(([k]) => !(k === 'beta' && ['croston','sba'].includes(id)) && !(k === 'q_t' && id === 'tsb')).map(([k,v]) => [symbolLabels[k] || k, k === 'x_standardized' ? <MathView compact latex={String.raw`x'_{j,t}=\frac{x_{j,t}-\mu_j}{\sigma_j}`}/> : v])}/>
      <Parameters title="Fixed parameters" values={model.fixed_parameters}/>
      <Parameters title="Computed / fitted parameters" values={model.fitted_parameters} skip={['coefficients', 'means', 'scales']}/>
      {Array.isArray(coefficients) && <>
        <h4>Fitted regression coefficients</h4>
        <Table headers={['Coefficient', 'Feature', 'β', 'μ', 'σ']} rows={coefficients.map((b, j) => {
          const feature = daily[0]?.terms?.[j]?.feature;
          return [`β${subscript(j)}`, featureNames[feature] || feature || `Feature ${j}`, <Numeric value={b}/>, <Numeric value={model.fitted_parameters.means?.[j]}/>, <Numeric value={model.fitted_parameters.scales?.[j]}/>];
        })}/>
      </>}
      <h4>Final fitted equation</h4><FittedEquation id={id} model={model}/>
      <h4>28-day numerical computations</h4>
      <p className="forecast-note">Displayed equations and parameters are rounded for readability; hover over numerical values or open “View original computation” for the original precision. Each substitution comes from the saved computation trace. Raw predictions are clipped to zero where required, then rounded to three decimal places. Future actual sales are not part of this forecast run.</p>
      <Table headers={['Day / date', 'Numerical substitution and inputs', 'Raw prediction (kg)', 'Expected demand (kg)']}
        rows={daily.map(d => [<>{d.day}<br/>{d.date}</>, <>
          <MathView compact latex={expressionLatex(d.substitution)} original={d.substitution}/>
          {d.reference_date && <small>Reference: {d.reference_date}{d.reference_type ? ` (${d.reference_type})` : ''}</small>}
          {d.fallback && <small>Recent mean fallback applied.</small>}
          {Array.isArray(d.terms) && <details className="fc-terms"><summary>View all feature values and contributions</summary><RegressionTerms terms={d.terms}/></details>}
          {d.S_h != null && <small>h = {d.h}; L = <Numeric value={d.L}/>; B = <Numeric value={d.B}/>; Sₕ = <Numeric value={d.S_h}/></small>}
        </>, <Numeric value={d.raw_prediction}/>, kg(d.saved_quantity_kg ?? d.prediction_kg)])}/>
      <p><strong>28-day total (sum of rounded daily quantities): {kg(model.total_rounded_prediction_kg)} kg</strong></p>
      <p className="forecast-note">Unrounded total: {display(model.total_prediction_kg)} kg.</p>
    </div>
  </details>;
}

export default function ForecastComputations({ run }) {
  const [models, setModels] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [opened, setOpened] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setModels(null);
    async function load() {
      try {
        const response = await fetch('/api/forecasts.php?computations=1', { credentials: 'same-origin', signal: controller.signal });
        if (response.status === 401) window.dispatchEvent(new Event('south-steak-session-ended'));
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Unable to load model computations.');
        const saved = data.products?.find(p => p.product === run.product)?.run;
        if (!saved || String(saved.runId) !== String(run.runId) || saved.stale) throw new Error('The saved forecast has changed. Close the dialog and refresh the dashboard.');
        const traces = saved.finalModelComputations;
        if (!traces || !Object.keys(traces).length) throw new Error('No computation trace is available. Generate a new forecast as an owner.');
        if (!controller.signal.aborted) {
          setModels(traces);
          setOpened(Object.keys(traces).filter(k => traces[k].selected_for_dashboard));
        }
      } catch (e) { if (!controller.signal.aborted) setError(e.message); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    load();
    return () => controller.abort();
  }, [run.product, run.runId, retry]);

  const entries = Object.keys(names).filter(k => models?.[k]);
  const extra = Object.keys(models || {}).filter(k => !names[k]);
  const keys = [...entries, ...extra];
  return <section className="forecast-detail-section fc-report">
    <style>{`
      .fc-report {color:#29221e; min-width:0;}
      .fc-report h4 {color:#681923;margin:20px 0 8px;font-size:15px;}
      .fc-report .fc-actions {display:flex;flex-wrap:wrap;gap:8px;margin:14px 0;}
      .fc-report .fc-actions button {background:#681923;color:#fff;border:1px solid #681923;border-radius:6px;padding:9px 14px;font:inherit;cursor:pointer;}
      .fc-report .fc-model {border:1px solid #dcc9ad;border-radius:8px;margin:10px 0;background:#fff;overflow:hidden;}
      .fc-report .fc-model > summary {padding:14px;background:#f9f4ea;color:#681923;cursor:pointer;overflow-wrap:anywhere;}
      .fc-report .fc-selected {display:inline-block;background:#681923;color:#fff;border-radius:4px;padding:3px 7px;font-size:11px;margin:0 8px;}
      .fc-report .fc-total {display:inline-block;margin-left:10px;font-weight:600;}
      .fc-report .fc-content {padding:18px;min-width:0;max-width:100%;box-sizing:border-box;}
      .fc-report .fc-math-scroll {overflow-x:auto;max-width:100%;padding:4px 0;}
      .fc-report .fc-math .katex-display {margin:8px 0;text-align:left;}
      .fc-report .fc-math .katex-display > .katex {text-align:left;}
      .fc-report .fc-math .katex {font-size:1.12em;}
      .fc-report .fc-math-compact .katex {font-size:1em;}
      .fc-report .fc-number {font-variant-numeric:tabular-nums;white-space:nowrap;}
      .fc-report .fc-original {font:12px "DM Sans",Arial,sans-serif;color:#55483e;margin-top:8px;}
      .fc-report .fc-original summary {cursor:pointer;}
      .fc-report .fc-original pre {white-space:pre-wrap;overflow-wrap:anywhere;font:12px Consolas,monospace;line-height:1.55;}
      .fc-report .fc-table {overflow-x:auto;max-width:100%;margin:8px 0 12px;}
      .fc-report table {width:100%;border-collapse:collapse;font-size:12px;}
      .fc-report th,.fc-report td {border:1px solid #e6d9c6;padding:8px;text-align:left;vertical-align:top;}
      .fc-report th {background:#f4ecdf;color:#681923;}
      .fc-report td {overflow-wrap:anywhere;}
      .fc-report .fc-equation,.fc-report .fc-expression {font-family:Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65;}
      .fc-report .fc-equation {background:#fcf8ef;border:1px solid #e6d9c6;border-radius:6px;padding:12px;}
      .fc-report .fc-terms {margin-top:8px;min-width:0;}
      .fc-report small {display:block;color:#55483e;margin-top:4px;}
    `}</style>
    <h3>Model Computations</h3>
    <p className="forecast-note">{run.label} · {run.forecastStart} – {run.forecastEnd} · Actual saved model-fitting and prediction computations. Validation WAPE is from historical model selection, not the future forecast.</p>
    {loading && <p role="status">Loading saved mathematical computations…</p>}
    {error && <><p role="alert" className="forecast-error">{error}</p><div className="fc-actions"><button type="button" onClick={() => setRetry(x => x + 1)}>Retry</button></div></>}
    {models && <>
      <p>{keys.length} forecasting methods · 28 forecast days per model</p>
      <div className="fc-actions"><button type="button" onClick={() => setOpened(keys)}>Expand All</button><button type="button" onClick={() => setOpened([])}>Collapse All</button></div>
      {keys.map(id => <ModelReport key={id} id={id} model={models[id]} expanded={opened.includes(id)} onToggle={(key, open) => setOpened(old => open ? (old.includes(key) ? old : [...old, key]) : old.filter(k => k !== key))}/>)}
    </>}
  </section>;
}