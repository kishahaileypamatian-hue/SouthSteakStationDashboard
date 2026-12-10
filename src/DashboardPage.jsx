
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadDashboardData } from './data/dashboardData';
import {
  DemandChart,
  YearlySalesChart,
  MonthlySalesChart,
  SalesInsights
} from './ReportCharts';
import ReportToolbar from './ReportToolbar';
import ForecastPanel from './ForecastPanel';
import PrintableSalesReport from './PrintableSalesReport';
import SectionNavigation from './SectionNavigation';
import { forecastDisplayRange } from './data/forecastData';
import './report.css';

const emptyRange = {
  start: '',
  end: ''
};

const amount = value =>
  Number(value).toLocaleString('en-PH', {
    maximumFractionDigits: 2
  });

const DASHBOARD_SECTIONS = [
  {
    id: 'sales-overview',
    label: 'Sales Overview'
  },
  {
    id: 'demand-chart',
    label: 'Actual vs Expected Demand'
  },
  {
    id: 'descriptive-sales',
    label: 'Descriptive Insights'
  },
  {
    id: 'monthly-sales',
    label: 'Monthly Comparison'
  },
  {
    id: 'yearly-sales',
    label: 'Yearly Comparison'
  }
];

export default function DashboardPage() {

  const [data, setData] = useState(null);
  const [product, setProduct] = useState('all');
  const [range, setRange] = useState(emptyRange);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError('');
    setData(null);

    loadDashboardData(
      product,
      range,
      controller.signal
    )
      .then(result => {
        if (!controller.signal.aborted) {
          setData(result);
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) {
          setError(failure.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();

  }, [
    product,
    range.start,
    range.end,
    reload
  ]);

  const displayedRange = data?.range || range;

  const products = data?.products || [
    {
      id: 'ribeye',
      label: 'Ribeye Steak'
    },
    {
      id: 'wagyu',
      label: 'Wagyu Cubes'
    }
  ];

  const hasSales =
    (data?.summary.salesRecords || 0) > 0;

  const forecastMessage =
    data?.forecastStatus === 'available'
      ? 'Forecast available'
      : data?.forecastStatus === 'partial'
        ? 'Partial forecast'
        : 'Forecast not generated';

  return (
    <div className="weekly-report">

      {!loading && data && (
  <PrintableSalesReport
    data={data}
    product={product}
    range={displayedRange}
  />
)}

      {/* Report Header */}

      <ReportToolbar
        title="Sales Report"
        products={products}
        product={product}
        onProduct={setProduct}
        range={displayedRange}
        onRange={value => setRange({ ...value })}
        onRefresh={() =>
          setReload(value => value + 1)
        }
        refreshing={loading}
        refreshLabel="Refresh sales report"
      />

      {/* Quick Links */}

      <SectionNavigation
        sections={DASHBOARD_SECTIONS}
      />

      {/* Import Data */}

      <div className="import-data-wrapper">

        <Link
          to="/import"
          className="import-data-button"
        >

          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 16V3"/>
            <path d="m7 8 5-5 5 5"/>
            <path d="M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>
          </svg>

          Import Data

        </Link>

      </div>

      {/* Selected Date Range */}

      {displayedRange.start &&
        displayedRange.end && (

          <p className="range-summary">
            {displayedRange.start} – {displayedRange.end}
            {' · Sucat hub'}
          </p>

        )}

      {/* Loading State */}

      {loading && (
        <p
          className="report-message"
          role="status"
        >
          Loading sales from the database…
        </p>
      )}

      {/* Error State */}

      {error && (

        <div
          className="report-message report-error"
          role="alert"
        >

          <p>{error}</p>

          <button
            type="button"
            onClick={() =>
              setReload(value => value + 1)
            }
          >
            Try again
          </button>

        </div>

      )}

      {/* Sales Overview */}

      {!loading && data && (

        <>

          {data.unresolvedImportIssues > 0 && (

            <p className="report-message report-warning">
              {data.unresolvedImportIssues} sales import
              issues need review. Invalid-date quantities
              are excluded from dated reports.
            </p>

          )}

          {data.summary.missingQuantityRecords > 0 && (

            <p className="report-message report-warning">
              {data.summary.missingQuantityRecords}
              {' '}records have missing quantities.
              Chart gaps mark incomplete daily totals.
            </p>

          )}

          <div
            id="sales-overview"
            className="sales-metrics quick-link-section"
          >

            <section>
              <span>Quantity sold</span>

              <strong>
                {amount(data.summary.quantityKg)} kg
              </strong>
            </section>

            <section>
              <span>Sales revenue</span>

              <strong>
                ₱{amount(data.summary.revenuePhp)}
              </strong>
            </section>

            <section>
              <span>Daily sales records</span>

              <strong>
                {amount(data.summary.salesRecords)}
              </strong>
            </section>

          </div>

          {!hasSales && (

            <p
              className="report-message"
              role="status"
            >
              No sales records in this range. Import the
              historical data or choose a date range
              containing sales.
            </p>

          )}

          {data.availableRange.start && (

            <p className="report-note">
              Sales data available:
              {' '}{data.availableRange.start}
              {' – '}{data.availableRange.end}.
              Revenue reflects the recorded price
              for each sale date.
            </p>

          )}

          {data.staleForecastProducts > 0 && (

            <p className="report-message report-warning">
              Saved forecasts in this range were excluded
              because sales have changed.
              Generate a new forecast.
            </p>

          )}

        </>

      )}

      {/* Actual Sales vs Expected Demand */}

      <div
        id="demand-chart"
        className="demand-forecast-block quick-link-section"
      >

        {!loading && data && (

          <>

            <DemandChart
              rows={data.demand}
              series={data.demandSeries}
              indicator={forecastMessage}
            />

            {data.forecastStatus !== 'available' && (

              <p className="report-note demand-forecast-note">

                {data.forecastStatus === 'partial'
                  ? 'Forecast lines appear for products with saved predictions in this range.'
                  : 'No current saved forecast covers this date range. Generate a forecast or use Show Forecast on Chart.'}

              </p>

            )}

          </>

        )}

        {/* 28-Day Forecast — included in demand section */}

        <ForecastPanel
          product={product}
          onShowForecast={runs => {

            const nextRange =
              forecastDisplayRange(runs);

            if (nextRange) {
              setRange(nextRange);
            }

            setReload(value => value + 1);

          }}
        />

      </div>

      {/* Historical Sales Analytics */}

      {!loading && data && (

        <div className="historical-sales-section">

          <div className="historical-section-heading">

            <h2>Historical Sales Analytics</h2>

          </div>

          {/* Descriptive Sales Insights */}

          <div
            id="descriptive-sales"
            className="quick-link-section"
          >

            <SalesInsights
              records={
                data.historicalSales?.yearly ?? []
              }
              products={products}
            />

          </div>

          {/* Monthly Sales Comparison */}

          <div
            id="monthly-sales"
            className="quick-link-section"
          >

            <MonthlySalesChart
              records={
                data.historicalSales?.monthly ?? []
              }
              products={products}
            />

          </div>

          {/* Yearly Sales Comparison */}

          <div
            id="yearly-sales"
            className="quick-link-section"
          >

            <YearlySalesChart
              records={
                data.historicalSales?.yearly ?? []
              }
              products={products}
            />

          </div>

        </div>

      )}

    </div>
  );
}
