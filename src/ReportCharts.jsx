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
import InterpretationGuide from './InterpretationGuide';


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


const chartInterpretations = {
  'Daily Sales Revenue': {
    description:
      'Displays recorded daily sales revenue in Philippine pesos. Higher points indicate greater recorded revenue, while lower points indicate reduced revenue.',
    purpose:
      'Monitor sales performance and identify periods of higher or lower revenue.'
  },

  'Sales Share by Product': {
    description:
      'Displays the contribution of each product to total recorded sales revenue. Larger segments represent a greater proportion of total revenue.',
    purpose:
      'Identify which products contribute more to overall sales revenue.'
  },

  'Yearly Sales Comparison': {
    description:
      'Compares annual sales quantities or revenue across products, depending on the selected metric. Higher bars indicate greater recorded sales. Incomplete years should be interpreted cautiously.',
    purpose:
      'Identify long-term sales trends and reassess inventory purchasing requirements.'
  },

  'Monthly Sales Comparison': {
    description:
      'Compares monthly sales quantities or revenue for the selected year. Differences between months may indicate seasonal patterns or changes in sales activity.',
    purpose:
      'Identify periods of higher or lower sales and prepare inventory accordingly.'
  },

  'Actual Sales vs Expected Demand': {
    description:
      'Displays recorded historical sales and forecasted sales quantities used as estimates of expected demand. Forecasted values are estimates and do not guarantee future sales.',
    purpose:
      'Anticipate future inventory requirements using historical sales patterns and forecasted demand.'
  },

  'Descriptive Sales Insights': {
    description:
      'Summarizes historical sales performance, including the best-selling product, highest-selling year, overall percentage changes, and recent year-over-year changes. Annual comparisons use complete yearly records.',
    purpose:
      'Understand historical product performance and support data-driven purchasing decisions.'
  }
};

export function ChartPanel({
  title,
  indicator,
  children,
  className = ''
}) {
  const interpretation = chartInterpretations[title];

  return (
    <section
      className={`report-panel ${className}`}
      aria-label={title}
    >
      <div className="chart-heading">
        <h2>{title}</h2>

        {indicator && (
          <span className="forecast-badge">
            {indicator}
          </span>
        )}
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
// Descriptive Analysis
  // DEFENSE: PRODUCT REVENUE SHARE
// Total revenue = sum of product revenue contributions.
// Product share = product revenue / total revenue * 100.
// Provides the basis for relative revenue contribution.
// Revenue share is different from sales quantity share.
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

 

 
    </ChartPanel>
  );
}

/* =========================================
   DESCRIPTIVE SALES INSIGHTS
   ========================================= */

// Descriptive Analysis
   // DEFENSE: DESCRIPTIVE SALES INSIGHTS
// Analyzes historical sales across complete calendar years.
// Computes total product sales, overall percentage change,
// latest year-over-year change, and sales rankings.
// Describes observed historical performance.
// Does not generate future sales predictions.
export function SalesInsights({
  records = [],
  products = []
}) {
  const years = [
    ...new Set(records.map(record => record.year))
  ].sort((a, b) => a - b);

// Descriptive Analysis
// DEFENSE: COMPARABLE HISTORICAL YEARS
// Includes only years with complete records
// for every selected product.
// Prevents incomplete years from distorting sales comparisons.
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
// Descriptive Analysis
// DEFENSE: TOTAL HISTORICAL PRODUCT SALES
// Formula: Q_total = sum of annual product quantities.
// Aggregates sales across comparable complete years.
// Used to determine the best-selling product.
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

// Descriptive Analysis
// DEFENSE: OVERALL SALES PERCENTAGE CHANGE
// Formula: PC = (S_final - S_initial) / S_initial * 100.
// S_final = sales quantity in the latest complete year.
// S_initial = sales quantity in the earliest complete year.
//
// Positive result = sales increase.
// Negative result = sales decrease.
// Zero result = no change.
//
// Previously presented 2021-2025 results:
// Ribeye = -69.36%.
// Wagyu = -46.40%.
//
// This is percentage change, not compound annual growth rate.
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

// Descriptive Analysis
// DEFENSE: YEAR OVER YEAR SALES CHANGE
// Formula: YoY = (S_current - S_previous) / S_previous * 100.
// Compares the latest complete year against the preceding year.
//
// Positive YoY = annual sales growth.
// Negative YoY = annual sales decline.
//
// Previously presented 2024-2025 results:
// Ribeye = -42.39%.
// Wagyu = -20.88%.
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

// Descriptive Analysis
// DEFENSE: BEST SELLING PRODUCT COMPUTATION
// Ranks products by total historical sales quantity.
// Sorts quantities from highest to lowest.
// Best-selling product = product with maximum total quantity.
// Uses comparable complete historical years.
  const rankedProducts = [...productTotals].sort(
    (a, b) => b.total - a.total
  );

  const bestProduct = rankedProducts[0];

// Descriptive Analysis
// DEFENSE: TOTAL SALES PER YEAR
// Formula: Y_total = sum of product quantities in year Y.
// Combines annual sales quantities across selected products.
// Provides the basis for identifying the highest-selling year.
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

// Descriptive Analysis
// DEFENSE: HIGHEST SELLING YEAR
// Highest-selling year = year with maximum total sales quantity.
// Sorts yearly totals from highest to lowest.
// Selects the year with the greatest observed sales quantity.
// This is descriptive analysis, not predictive forecasting.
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
