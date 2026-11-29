import { useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  BarElement,
  Tooltip,
  Legend
} from 'chart.js';

import { Line, Doughnut, Bar } from 'react-chartjs-2';
import { dateLabel } from './data/dashboardData';
import { demandChartData } from './data/demandChartData';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  BarElement,
  Tooltip,
  Legend
);
const lineOptions = {
  responsive: true, maintainAspectRatio: false, animation: false,
  interaction: { mode: 'index', intersect: false },
  plugins: { legend: { labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 18, color: '#333', font: { family: 'Arial', size: 12 } } } },
  scales: {
    x: { grid: { display: false }, ticks: { color: '#444', maxRotation: 0, autoSkip: true } },
    y: { beginAtZero: true, border: { display: false }, grid: { color: '#e4e4e4' }, ticks: { color: '#444' } },
  },
};
const dataset = (label, color, data) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 6, tension: 0.3 });

export function ChartPanel({ title, indicator, children, className = '' }) {
  return <section className={`report-panel ${className}`} aria-label={title}><div className="chart-heading"><h2>{title}</h2>{indicator && <span className="forecast-badge">{indicator}</span>}</div>{children}</section>;
}

function aggregateWeeklyDemand(rows, datasets) {
  if (!rows.length) {
    return { labels: [], datasets: [] };
  }

  const dayMs = 24 * 60 * 60 * 1000;

  const toTime = date =>
    Date.parse(`${date.slice(0, 10)}T00:00:00Z`);

  const toDate = time =>
    new Date(time).toISOString().slice(0, 10);

  const start = Math.min(
    ...rows.map(row => toTime(row.date))
  );

  const end = Math.max(
    ...rows.map(row => toTime(row.date))
  );

  const groups = [];

  for (
    let weekStart = start;
    weekStart <= end;
    weekStart += 7 * dayMs
  ) {
    const weekEnd = Math.min(
      weekStart + 6 * dayMs,
      end
    );

    const indexes = rows
      .map((row, index) => ({
        time: toTime(row.date),
        index
      }))
      .filter(row =>
        row.time >= weekStart &&
        row.time <= weekEnd
      )
      .map(row => row.index);

    groups.push({
      indexes,
      expectedDays:
        Math.round((weekEnd - weekStart) / dayMs) + 1,
      label:
        `${dateLabel(toDate(weekStart))} – ` +
        `${dateLabel(toDate(weekEnd))}`
    });
  }

  return {
    labels: groups.map(group => group.label),

    datasets: datasets.map(item => ({
      ...item,

      data: groups.map(group => {
        const values = group.indexes.map(
          index => item.data[index]
        );

        const valid = values.filter(value =>
          value !== null &&
          value !== undefined &&
          Number.isFinite(Number(value))
        );

        if (
          group.expectedDays !== 7 ||
          valid.length !== 7
        ) {
          return null;
        }

        return Number(
          valid.reduce(
            (sum, value) => sum + Number(value),
            0
          ).toFixed(3)
        );
      }),

      tension: 0,
      spanGaps: false
    }))
  };
}

export function DemandChart({
  rows,
  series,
  indicator = 'Forecast not generated'
}) {
  const [view, setView] = useState('daily');

  const isWeekly = view === 'weekly';

  const dailyDatasets = demandChartData(rows, series);

  const chartData = isWeekly
    ? aggregateWeeklyDemand(rows, dailyDatasets)
    : {
        labels: rows.map(row => dateLabel(row.date)),
        datasets: dailyDatasets
      };

const options = {
    ...lineOptions,

    plugins: {
      ...lineOptions.plugins,

      legend: {
        position: 'top',
        labels: {
          usePointStyle: false,
          boxWidth: 44,
          boxHeight: 0,
          padding: 18,
          font: {
            family: 'DM Sans',
            size: 12
          }
        }
      },

      tooltip: {
        callbacks: {
          label: context => {
            const label = context.dataset.label ?? '';

            const value = Number(
              context.parsed.y
            ).toLocaleString('en-PH', {
              maximumFractionDigits: 2
            });

            const expected = /forecast/i.test(label);

            return `${label}: ${value} kg${
              expected ? ' (expected)' : ''
            }`;
          }
        }
      }
    },

    scales: {
      ...lineOptions.scales,

      x: {
        ...lineOptions.scales.x,

        title: {
          display: true,
          text: isWeekly ? 'WEEKLY PERIOD' : 'DATE',
          color: '#333'
        }
      },

      y: {
        ...lineOptions.scales.y,

        title: {
          display: true,
          text: isWeekly
            ? 'KILOGRAMS PER WEEK'
            : 'KILOGRAMS PER DAY',
          color: '#333'
        }
      }
    }
  };

  return (
    <ChartPanel
      title="Actual Sales vs Expected Demand"
      indicator={indicator}
      className="demand-panel"
    >

      <div className="demand-chart-toolbar">

        <p className="report-note">
          Solid lines: actual sales.
          Dashed lines: expected demand.
          Missing values appear as gaps.
        </p>

        <div
          className="demand-view-toggle"
          role="group"
          aria-label="Demand chart view"
        >

          <button
            type="button"
            className={
              !isWeekly ? 'active' : ''
            }
            aria-pressed={!isWeekly}
            onClick={() => setView('daily')}
          >
            Daily
          </button>

          <button
            type="button"
            className={
              isWeekly ? 'active' : ''
            }
            aria-pressed={isWeekly}
            onClick={() => setView('weekly')}
          >
            Weekly
          </button>

        </div>

      </div>

      {isWeekly && (
        <p className="report-note">
          Each point represents the total demand for
          seven consecutive days. Incomplete weeks
          are displayed as gaps.
        </p>
      )}

      <div className="line-chart">

        {rows.length ? (
          <Line
            options={options}
            data={chartData}
            role="img"
            aria-label={
              isWeekly
                ? 'Weekly actual sales and expected demand'
                : 'Daily actual sales and expected demand'
            }
          />
        ) : (
          <EmptyChart />
        )}

      </div>

    </ChartPanel>
  );
}

export function SalesChart({ rows }) {
  return <ChartPanel title="Daily Sales Revenue"><div className="line-chart sales-chart">{rows.length ? <Line options={lineOptions} data={{ labels: rows.map(row => dateLabel(row.date)), datasets: [dataset('Sales (₱)', '#477cff', rows.map(row => row.sales))] }} role="img" aria-label="Sales trend in Philippine pesos"/> : <EmptyChart/>}</div></ChartPanel>;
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

/* =========================================
   HISTORICAL SALES ANALYTICS
   ========================================= */

const historicalColors = {
  ribeye: '#b71c2b',
  wagyu: '#c9743d'
};

const monthLabels = [
  'Jan', 'Feb', 'Mar', 'Apr',
  'May', 'Jun', 'Jul', 'Aug',
  'Sep', 'Oct', 'Nov', 'Dec'
];

const formatSalesValue = (value, mode) => {
  if (value == null) return 'Unavailable';

  const formatted = Number(value).toLocaleString(
    'en-PH',
    {
      maximumFractionDigits: mode === 'revenue' ? 2 : 3
    }
  );

  return mode === 'revenue'
    ? `₱${formatted}`
    : `${formatted} kg`;
};

function HistoricalMetricToggle({ mode, onChange }) {
  return (
    <div
      className="demand-view-toggle"
      role="group"
      aria-label="Historical sales metric"
    >
      <button
        type="button"
        className={mode === 'quantity' ? 'active' : ''}
        aria-pressed={mode === 'quantity'}
        onClick={() => onChange('quantity')}
      >
        Quantity Sold
      </button>

      <button
        type="button"
        className={mode === 'revenue' ? 'active' : ''}
        aria-pressed={mode === 'revenue'}
        onClick={() => onChange('revenue')}
      >
        Sales Revenue
      </button>
    </div>
  );
}

function historicalChartOptions(mode, xTitle) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,

    interaction: {
      mode: 'index',
      intersect: false
    },

    plugins: {
      legend: {
        position: 'top',
        labels: {
          usePointStyle: true,
          padding: 18,
          color: '#333',
          font: {
            family: 'Arial',
            size: 12
          }
        }
      },

      tooltip: {
        callbacks: {
          label: context => {
            const record =
              context.dataset.records?.[context.dataIndex];

            const value = formatSalesValue(
              context.raw,
              mode
            );

            const incomplete = record && !record.complete
              ? ' · Incomplete period'
              : '';

            return `${context.dataset.label}: ${value}${incomplete}`;
          },

          afterLabel: context => {
            const record =
              context.dataset.records?.[context.dataIndex];

            if (!record) return '';

            const notes = [
              `Coverage: ${record.observedDays}/${record.expectedDays} days`
            ];

            if (mode === 'revenue') {
              if (record.missingRevenueRecords > 0) {
                notes.push(
                  `${record.missingRevenueRecords} missing revenue records`
                );
              }

              if (record.estimatedRevenueRecords > 0) {
                notes.push(
                  `${record.estimatedRevenueRecords} estimated revenue records`
                );
              }
            }

            return notes;
          }
        }
      }
    },

    scales: {
      x: {
        stacked: false,
        grid: {
          display: false
        },
        ticks: {
          color: '#444'
        },
        title: {
          display: true,
          text: xTitle,
          color: '#333'
        }
      },

      y: {
        stacked: false,
        beginAtZero: true,

        grid: {
          color: '#e4e4e4'
        },

        title: {
          display: true,
          text: mode === 'revenue'
            ? 'SALES REVENUE (PHP)'
            : 'QUANTITY SOLD (KG)',
          color: '#333'
        },

        ticks: {
          color: '#444',
          callback: value =>
            mode === 'revenue'
              ? `₱${Number(value).toLocaleString('en-PH')}`
              : Number(value).toLocaleString('en-PH')
        }
      }
    }
  };
}

function historicalDataset(product, records, mode) {
  const color =
    historicalColors[product.id] || '#681c25';

  return {
    label: product.label,

    data: records.map(record =>
      record?.[mode] == null
        ? null
        : Number(record[mode])
    ),

    records,

    backgroundColor: records.map(record =>
      record && (
        !record.complete ||
        (
          mode === 'revenue' &&
          record.missingRevenueRecords > 0
        )
      )
        ? `${color}99`
        : color
    ),

    borderColor: color,
    borderWidth: 1,
    borderRadius: 4,
    maxBarThickness: 45,
    categoryPercentage: 0.8,
    barPercentage: 0.9
  };
}


/* =========================================
   YEARLY SALES COMPARISON
   ========================================= */

export function YearlySalesChart({
  records = [],
  products = []
}) {
  const [mode, setMode] = useState('quantity');

  const years = [
    ...new Set(records.map(record => record.year))
  ].sort((a, b) => a - b);

  const datasets = products.map(product => {
    const values = years.map(year =>
      records.find(record =>
        Number(record.productId) ===
          Number(product.productId) &&
        record.year === year
      ) ?? null
    );

    return historicalDataset(
      product,
      values,
      mode
    );
  });

  const chartData = {
    labels: years.map(String),
    datasets
  };

  const hasValues = datasets.some(item =>
    item.data.some(value => value !== null)
  );

  return (
    <ChartPanel
      title="Yearly Sales Comparison"
      className="historical-sales-panel"
    >
      <div className="historical-chart-toolbar">
        <p className="report-note">
          Compare annual sales performance
          across products.
        </p>

        <HistoricalMetricToggle
          mode={mode}
          onChange={setMode}
        />
      </div>

      <div className="historical-bar-chart">
        {hasValues ? (
          <Bar
            data={chartData}
            options={historicalChartOptions(
              mode,
              'YEAR'
            )}
            role="img"
            aria-label="Yearly sales comparison by product"
          />
        ) : (
          <EmptyChart />
        )}
      </div>

      <p className="report-note">
        Covers all available historical sales,
        independently of the dashboard date filter.
        Faded bars indicate incomplete periods or
        incomplete revenue records. Missing data
        is not treated as zero.
      </p>

      {mode === 'revenue' && (
        <p className="report-note">
            Revenue is calculated using recorded sales quantities and product prices applicable on each sale date.
        </p>
      )}
    </ChartPanel>
  );
}


/* =========================================
   MONTHLY SALES COMPARISON
   ========================================= */

export function MonthlySalesChart({
  records = [],
  products = []
}) {
  const [mode, setMode] = useState('quantity');
  const [selectedYear, setSelectedYear] = useState('');

  const years = [
    ...new Set(records.map(record => record.year))
  ].sort((a, b) => b - a);

  const year = years.includes(Number(selectedYear))
    ? Number(selectedYear)
    : years[0];

  const months = Array.from(
    { length: 12 },
    (_, index) => index + 1
  );

  const datasets = products.map(product => {
    const values = months.map(month =>
      records.find(record =>
        Number(record.productId) ===
          Number(product.productId) &&
        record.year === year &&
        record.month === month
      ) ?? null
    );

    return historicalDataset(
      product,
      values,
      mode
    );
  });

  const chartData = {
    labels: monthLabels,
    datasets
  };

  const hasValues = datasets.some(item =>
    item.data.some(value => value !== null)
  );

  return (
    <ChartPanel
      title="Monthly Sales Comparison"
      className="historical-sales-panel"
    >
      <div className="historical-chart-toolbar">
        <label className="historical-year-control">
          Select year

          <select
            value={year ?? ''}
            onChange={event =>
              setSelectedYear(event.target.value)
            }
          >
            {!years.length && (
              <option value="">No data</option>
            )}

            {years.map(value => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>

        <HistoricalMetricToggle
          mode={mode}
          onChange={setMode}
        />
      </div>

      <div className="historical-bar-chart">
        {hasValues ? (
          <Bar
            data={chartData}
            options={historicalChartOptions(
              mode,
              'MONTH'
            )}
            role="img"
            aria-label={`Monthly sales comparison for ${year}`}
          />
        ) : (
          <EmptyChart />
        )}
      </div>

 

      {mode === 'revenue' && (
        <p className="report-note">
          Revenue is calculated using recorded sales quantities and product prices applicable on each sale date.
        </p>
      )}
    </ChartPanel>
  );
}

/* =========================================
   DESCRIPTIVE SALES INSIGHTS
   ========================================= */

export function SalesInsights({
  records = [],
  products = []
}) {
  const years = [
    ...new Set(records.map(record => record.year))
  ].sort((a, b) => a - b);

  const completeYears = years.filter(year =>
    products.length > 0 &&
    products.every(product =>
      records.some(record =>
        Number(record.productId) ===
          Number(product.productId) &&
        record.year === year &&
        record.complete
      )
    )
  );

  if (!completeYears.length) {
    return (
      <ChartPanel
        title="Descriptive Sales Insights"
        className="sales-insights-panel"
      >
        <p className="report-note">
          Complete annual sales records are needed
          for reliable historical comparisons.
        </p>
      </ChartPanel>
    );
  }

  const completeRecords = records.filter(record =>
    completeYears.includes(record.year) &&
    products.some(product =>
      Number(product.productId) ===
        Number(record.productId)
    )
  );

  const firstYear = completeYears[0];
  const lastYear = completeYears.at(-1);

  const productTotals = products.map(product => {
    const values = completeRecords.filter(record =>
      Number(record.productId) ===
        Number(product.productId)
    );

    const total = values.reduce(
      (sum, record) =>
        sum + Number(record.quantity),
      0
    );

    const first = values.find(
      record => record.year === firstYear
    );

    const last = values.find(
      record => record.year === lastYear
    );

    const previous = values.find(
      record => record.year === lastYear - 1
    );

    const change =
      firstYear !== lastYear &&
      first &&
      last &&
      first.quantity > 0
        ? (
            (last.quantity - first.quantity) /
            first.quantity
          ) * 100
        : null;

    const yearOverYear =
      previous &&
      last &&
      previous.quantity > 0
        ? (
            (last.quantity - previous.quantity) /
            previous.quantity
          ) * 100
        : null;

    return {
      ...product,
      total,
      change,
      yearOverYear
    };
  });

  const rankedProducts = [...productTotals].sort(
    (a, b) => b.total - a.total
  );

  const bestProduct = rankedProducts[0];

  const yearTotals = completeYears.map(year => ({
    year,
    total: completeRecords
      .filter(record => record.year === year)
      .reduce(
        (sum, record) =>
          sum + Number(record.quantity),
        0
      )
  }));

  const bestYear = [...yearTotals].sort(
    (a, b) => b.total - a.total
  )[0];

  const formatChange = value => {
    if (value == null) return 'N/A';

    return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
  };

  const changeClass = value =>
    value == null
      ? ''
      : value > 0
        ? 'positive'
        : value < 0
          ? 'negative'
          : '';

  const allDeclining =
    productTotals.length > 0 &&
    productTotals.every(product =>
      product.change != null &&
      product.change < 0
    );

  const allIncreasing =
    productTotals.length > 0 &&
    productTotals.every(product =>
      product.change != null &&
      product.change > 0
    );

  const excludedYears = years.filter(
    year => !completeYears.includes(year)
  );

  return (
    <ChartPanel
      title="Descriptive Sales Insights"
      className="sales-insights-panel"
    >
      <p className="report-note">
        Analysis based on complete annual sales
        records from {firstYear} to {lastYear}.
      </p>

      <div className="sales-insight-grid">

        <article className="sales-insight-card">
          <span>Best-selling product</span>

          <h3>{bestProduct.label}</h3>

          <strong>
            {formatSalesValue(
              bestProduct.total,
              'quantity'
            )}
          </strong>
        </article>

        <article className="sales-insight-card">
          <span>Highest-selling year</span>

          <h3>{bestYear.year}</h3>

          <strong>
            {formatSalesValue(
              bestYear.total,
              'quantity'
            )}
          </strong>
        </article>

        {productTotals.map(product => (
          <article
            key={product.id}
            className="sales-insight-card"
          >
            <span>
              {product.label} sales change
            </span>

            <h3>
              {firstYear} – {lastYear}
            </h3>

            <strong
              className={changeClass(
                product.change
              )}
            >
              {formatChange(product.change)}
            </strong>

            <small>
              Latest year-over-year change:{' '}
              {formatChange(product.yearOverYear)}
            </small>
          </article>
        ))}

      </div>


    </ChartPanel>
  );
}
