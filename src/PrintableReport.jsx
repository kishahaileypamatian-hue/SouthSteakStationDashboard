export default function PrintableReport({
  title,
  product,
  range,
  children
}) {
  return (
    <article className="formal-print-report">

      <header className="formal-report-header">
        <h1>SOUTH STEAK STATION</h1>
        <p>Decision Support System — Sucat Hub</p>
        <h2>{title}</h2>
      </header>

      <div className="formal-report-meta">
        <p><b>Branch:</b> Sucat Hub</p>

        <p><b>Product:</b> {product}</p>

        <p>
          <b>Reporting period:</b>{' '}
          {range?.start || '—'} to {range?.end || '—'}
        </p>

        <p>
          <b>Date generated:</b>{' '}
          {new Date().toLocaleDateString('en-PH', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
          })}
        </p>
      </div>

      {children}

      <footer className="formal-report-footer">
        <p>System-generated report</p>
        <p>South Steak Station — Decision Support System</p>
      </footer>

    </article>
  );
}