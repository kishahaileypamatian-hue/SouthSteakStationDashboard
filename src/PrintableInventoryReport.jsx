import PrintableReport from './PrintableReport';

const kg = value =>
  Number(value).toLocaleString('en-PH', {
    maximumFractionDigits: 3
  });

export default function PrintableInventoryReport({
  cards,
  data,
  product,
  range
}) {
  if (!data?.schemaReady) return null;

  const selectedProduct =
    product === 'all'
      ? 'All Products'
      : cards[0]?.label || product;

  const reliable =
    cards.length > 0 &&
    cards.every(item =>
      item.complete &&
      item.kg !== null &&
      item.kg >= 0
    );

  const total = reliable
    ? cards.reduce((sum, item) => sum + item.kg, 0)
    : null;

  return (
    <PrintableReport
      title="Inventory Status Report"
      product={selectedProduct}
      range={range}
    >

      <section className="formal-report-section">

        <h3>I. Inventory Summary</h3>

        <p>
          Closing inventory as of{' '}
          <strong>{data.range.end}</strong>.
        </p>

        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Closing Stock (kg)</th>
              <th>Record Status</th>
            </tr>
          </thead>

          <tbody>
            {cards.map(item => (
              <tr key={item.id}>
                <td>{item.label}</td>

                <td>
                  {item.complete && item.kg !== null
                    ? kg(item.kg)
                    : 'Unavailable'}
                </td>

                <td>
                  {!item.complete
                    ? 'Incomplete'
                    : item.kg === null
                      ? 'Unavailable'
                      : item.kg < 0
                        ? 'Requires review'
                        : 'Complete'}
                </td>
              </tr>
            ))}

            <tr className="formal-report-total">
              <td>Total Available Stock</td>
              <td>
                {total === null
                  ? 'Unavailable'
                  : kg(total)}
              </td>
              <td>{reliable ? 'Complete' : 'Requires review'}</td>
            </tr>
          </tbody>
        </table>

      </section>

      <section className="formal-report-section">

        <h3>II. Physical Inventory References</h3>

        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Physical Count</th>
              <th>Count Date</th>
              <th>Timing</th>
            </tr>
          </thead>

          <tbody>
            {cards.map(item => (
              <tr key={item.id}>
                <td>{item.label}</td>

                <td>
                  {item.count
                    ? `${kg(item.count.kg)} kg`
                    : 'Unavailable'}
                </td>

                <td>{item.count?.date || '—'}</td>

                <td>
                  {!item.count
                    ? '—'
                    : item.count.timing === 'before_opening'
                      ? 'Before opening'
                      : 'After closing'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

      </section>

      <section className="formal-report-section">

        <h3>III. Inventory Findings</h3>

        {total !== null && (
          <p>
            The total calculated closing inventory
            for the selected products is{' '}
            <strong>{kg(total)} kg</strong>.
          </p>
        )}

        {cards.map(item => (
          <p key={item.id}>
            <strong>{item.label}:</strong>{' '}
            {item.complete && item.kg !== null
              ? `Calculated closing stock is ${kg(item.kg)} kg.`
              : 'A complete closing balance is unavailable.'}
            {' '}{item.reason}
          </p>
        ))}

      </section>

      <section className="formal-report-section">

        <h3>IV. Remarks</h3>

        <p>
          Closing inventory is calculated using
          verified physical stock counts, recorded
          sales, restocks, spoilage and inventory
          adjustments.
        </p>

        <p>
          Missing sales records are not treated as
          zero sales.
        </p>

        {data.range.end < data.today && (
          <p>
            This report represents historical closing
            inventory as of {data.range.end} and may
            not reflect subsequent transactions.
          </p>
        )}

      </section>

    </PrintableReport>
  );
}