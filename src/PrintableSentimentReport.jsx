import PrintableReport from './PrintableReport';

export default function PrintableSentimentReport({
  data,
  filters
}) {
  if (!data) return null;

  const total = data.summary.total || 0;

  const categories = [
    { key: 'positive', label: 'Positive' },
    { key: 'neutral', label: 'Neutral' },
    { key: 'negative', label: 'Negative' }
  ];

  const classified = categories.reduce(
    (sum, item) =>
      sum + Number(data.summary[item.key] || 0),
    0
  );

  const unclassified = Math.max(0, total - classified);

  const percentage = count =>
    total > 0
      ? `${(count / total * 100).toFixed(2)}%`
      : '—';

  const product = {
    all: 'All Products',
    ribeye: 'Ribeye Steak',
    wagyu: 'Wagyu Cubes',
    general: 'General / unassigned'
  }[filters.product] || filters.product;

  return (
    <PrintableReport
      title="Customer Sentiment Analysis Report"
      product={product}
      range={{
        start: filters.start || data.availableRange?.start,
        end: filters.end || data.availableRange?.end
      }}
    >

      <section className="formal-report-section">

        <h3>I. Feedback Summary</h3>

        <p>
          Total feedback in the sentiment summary:{' '}
          <strong>{total}</strong>.
        </p>

        <p>
          Review status filter:{' '}
          {filters.pending === '1'
            ? 'Unverified results only'
            : 'All review statuses'}
        </p>

        <p>
          Feedback list sentiment filter:{' '}
          {filters.sentiment === 'all'
            ? 'All sentiments'
            : filters.sentiment}
        </p>

        {filters.search && (
          <p>
            Search filter: {filters.search}
          </p>
        )}

        <table>
          <thead>
            <tr>
              <th>Sentiment</th>
              <th>Frequency</th>
              <th>Percentage</th>
            </tr>
          </thead>

          <tbody>
            {categories.map(item => {

              const count = Number(
                data.summary[item.key] || 0
              );

              return (
                <tr key={item.key}>
                  <td>{item.label}</td>
                  <td>{count}</td>
                  <td>{percentage(count)}</td>
                </tr>
              );

            })}

            {unclassified > 0 && (
              <tr>
                <td>Unclassified</td>
                <td>{unclassified}</td>
                <td>{percentage(unclassified)}</td>
              </tr>
            )}

            <tr className="formal-report-total">
              <td>Total</td>
              <td>{total}</td>
              <td>{total > 0 ? '100%' : '—'}</td>
            </tr>
          </tbody>
        </table>

      </section>

      <section className="formal-report-section">

        <h3>II. Sentiment Analysis Findings</h3>

        {total > 0 ? (
          <p>
            Of the {total} feedback entries in the
            summary,{' '}
            {data.summary.positive || 0} were
            classified as positive
            ({percentage(data.summary.positive || 0)}),{' '}
            {data.summary.neutral || 0} as neutral
            ({percentage(data.summary.neutral || 0)}),{' '}
            and {data.summary.negative || 0} as negative
            ({percentage(data.summary.negative || 0)}).
          </p>
        ) : (
          <p>
            No feedback records are available for
            the selected filters.
          </p>
        )}

      </section>

      <section className="formal-report-section">

        <h3>III. Business Interpretation</h3>

        <p>
          Positive feedback can help identify favorable
          customer experiences. Neutral and negative
          feedback may identify concerns requiring
          further review.
        </p>

        <p>
          Automatically classified feedback should be
          reviewed when its meaning is ambiguous or
          context-dependent.
        </p>

      </section>

      <section className="formal-report-section">

        <h3>IV. Limitations and Remarks</h3>

        <p>
          Sentiment percentages represent the available
          customer feedback dataset and should not be
          interpreted as the satisfaction rate of all
          customers.
        </p>

        <p>
          Sentiment analysis provides supplementary
          business insights and is not directly used
          as a numerical input to demand forecasting
          or replenishment calculations.
        </p>

        <p>
          This summary excludes individual customer
          names and full feedback posts.
        </p>

      </section>

    </PrintableReport>
  );
}