import PrintableReport from './PrintableReport';

const kg = value =>
  Number(value).toLocaleString('en-PH', {
    maximumFractionDigits: 3
  });

export function PrintableRecommendationSection({
  label,
  result,
  stock,
  asOf
}) {
  return (
    <section className="formal-report-section">

      <h3>{label}</h3>

      {!result?.ready ? (
        <p>
          Recommendation unavailable.{' '}
          {result?.reason || 'Required data is incomplete.'}
        </p>
      ) : (
        <>

          <p>
            <strong>Stock reference date:</strong>{' '}
            {asOf}
          </p>

          <p>
            <strong>Coverage:</strong>{' '}
            {result.coverageStart} to{' '}
            {result.coverageEnd} ({result.days} days)
          </p>

          <table>
            <thead>
              <tr>
                <th>Planning Indicator</th>
                <th>Quantity (kg)</th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td>Expected demand</td>
                <td>{kg(result.demandKg)}</td>
              </tr>

              <tr>
                <td>Available stock</td>
                <td>{kg(stock.kg)}</td>
              </tr>

              <tr>
                <td>Safety stock</td>
                <td>{kg(result.safetyKg)}</td>
              </tr>

              <tr>
                <td>Target stock</td>
                <td>{kg(result.targetKg)}</td>
              </tr>

              <tr>
                <td>
                  {result.orderKg > 0
                    ? 'Inventory shortfall'
                    : 'Stock above target'}
                </td>

                <td>
                  {kg(Math.abs(
                    result.targetKg - stock.kg
                  ))}
                </td>
              </tr>

              <tr className="formal-report-total">
                <td>Suggested replenishment</td>
                <td>{kg(result.orderKg)}</td>
              </tr>
            </tbody>
          </table>

          <p>
            <strong>Inventory status:</strong>{' '}
            {result.orderKg > 0
              ? 'Restock needed'
              : 'Sufficient stock'}
          </p>

          <p>
            <strong>Recommendation analysis:</strong>{' '}

            {result.orderKg > 0
              ? `The available inventory of ${kg(stock.kg)} kg is below the target stock of ${kg(result.targetKg)} kg. The shortfall of ${kg(result.targetKg - stock.kg)} kg results in a suggested replenishment of ${kg(result.orderKg)} kg, rounded upward to the ordering increment.`
              : `The available inventory of ${kg(stock.kg)} kg meets the target stock of ${kg(result.targetKg)} kg, with ${kg(stock.kg - result.targetKg)} kg above the target. Therefore, no additional inventory is recommended.`}
          </p>

          {result.warning && (
            <p>{result.warning}</p>
          )}

        </>
      )}

    </section>
  );
}

export default function PrintableRecommendationReport({
  products,
  range,
  product,
  asOf,
  today,
  children
}) {
  const selectedProduct =
    product === 'all'
      ? 'All Products'
      : products.find(item => item.id === product)?.label
        || product;

  return (
    <PrintableReport
      title="Replenishment Recommendation Report"
      product={selectedProduct}
      range={range}
    >

      <section className="formal-report-section">

        <h3>I. Planning Information</h3>

        <p>Closing stock reference: {asOf || 'Unavailable'}.</p>

        {asOf && today && asOf < today && (
          <p>
            Historical planning assessment. Verify
            current inventory before placing an order.
          </p>
        )}

      </section>

      <section className="formal-report-section">
        <h3>II. Product Recommendations</h3>
        {children}
      </section>

      <section className="formal-report-section">

        <h3>III. Planning Remarks</h3>

        <p>
          A zero replenishment recommendation indicates
          sufficient inventory for the selected target,
          not an absence of forecasted demand.
        </p>

        <p>
          Recommendations are advisory. Supplier delivery
          delays, product shelf life, storage capacity,
          pending deliveries and reservations must be
          considered before purchasing.
        </p>

        <p>No purchase order is placed automatically.</p>

      </section>

    </PrintableReport>
  );
}