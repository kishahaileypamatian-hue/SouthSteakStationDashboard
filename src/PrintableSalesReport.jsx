import PrintableReport from './PrintableReport';

const amount = value =>
  Number(value).toLocaleString('en-PH', {
    maximumFractionDigits: 3
  });

const peso = value =>
  Number(value).toLocaleString('en-PH', {
    style: 'currency',
    currency: 'PHP'
  });

export default function PrintableSalesReport({
  data,
  product,
  range
}) {
  if (!data) return null;

  const summary = data.summary;

  const selectedProduct =
    product === 'all'
      ? 'All Products'
      : data.products.find(item => item.id === product)?.label
        || product;

  const productRows = (data.demandSeries || []).map(item => ({
    id: item.id,
    name: item.label,
    quantity: item.values.reduce(
      (sum, row) => sum + Number(row.actual ?? 0),
      0
    ),
    revenue: data.shares?.find(
      row => row.id === item.id
    )?.value ?? 0
  }));

  return (
    <PrintableReport
      title="Sales Performance Report"
      product={selectedProduct}
      range={range}
    >

      <section className="formal-report-section">

        <h3>I. Sales Summary</h3>

        <table>
          <thead>
            <tr>
              <th>Performance Indicator</th>
              <th>Result</th>
            </tr>
          </thead>

          <tbody>
            <tr>
              <td>Total quantity sold</td>
              <td>{amount(summary.quantityKg)} kg</td>
            </tr>

            <tr>
              <td>Total sales revenue</td>
              <td>{peso(summary.revenuePhp)}</td>
            </tr>

            <tr>
              <td>Daily sales records</td>
              <td>{amount(summary.salesRecords)}</td>
            </tr>

            <tr>
              <td>Records with missing quantities</td>
              <td>{summary.missingQuantityRecords}</td>
            </tr>
          </tbody>
        </table>

      </section>

      <section className="formal-report-section">

        <h3>II. Product Sales Breakdown</h3>

        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Quantity Sold (kg)</th>
              <th>Sales Revenue</th>
            </tr>
          </thead>

          <tbody>
            {productRows.map(row => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{amount(row.quantity)}</td>
                <td>{peso(row.revenue)}</td>
              </tr>
            ))}

            <tr className="formal-report-total">
              <td>Total</td>
              <td>{amount(summary.quantityKg)}</td>
              <td>{peso(summary.revenuePhp)}</td>
            </tr>
          </tbody>
        </table>

      </section>

      <section className="formal-report-section">

        <h3>III. Sales Performance Findings</h3>

        <p>
          During the selected reporting period, a total of{' '}
          <strong>{amount(summary.quantityKg)} kg</strong>{' '}
          was recorded as sold, generating total reported
          revenue of{' '}
          <strong>{peso(summary.revenuePhp)}</strong>{' '}
          across {amount(summary.salesRecords)} daily
          product sales records.
        </p>

        {productRows.map(row => (
          <p key={row.id}>
            <strong>{row.name}:</strong>{' '}
            Recorded sales amounted to{' '}
            {amount(row.quantity)} kg, with a reported
            revenue of {peso(row.revenue)}.

            {summary.revenuePhp > 0 && (
              <>
                {' '}This represents{' '}
                {(row.revenue / summary.revenuePhp * 100)
                  .toFixed(2)}% of total reported revenue.
              </>
            )}
          </p>
        ))}

      </section>

      <section className="formal-report-section">

        <h3>IV. Data Quality and Remarks</h3>

        <p>
          This report summarizes sales records within
          the selected reporting period.
        </p>

        <p>
          Revenue may include estimated amounts calculated
          using applicable historical product prices.
          Missing quantities are not assumed to be zero sales.
        </p>

        {summary.missingQuantityRecords > 0 && (
          <p>
            {summary.missingQuantityRecords} records have
            missing quantities. Reported sales totals may
            therefore be incomplete.
          </p>
        )}

        {data.unresolvedImportIssues > 0 && (
          <p>
            {data.unresolvedImportIssues} unresolved sales
            import issues require review.
          </p>
        )}

        {data.staleForecastProducts > 0 && (
          <p>
            Previously saved forecasts were excluded
            because sales records have changed.
          </p>
        )}

        {summary.salesRecords === 0 && (
          <p>
            No sales records are available for the
            selected reporting period.
          </p>
        )}

      </section>

    </PrintableReport>
  );
}