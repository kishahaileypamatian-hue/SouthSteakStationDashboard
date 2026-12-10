
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { submitManualSales } from './data/manualSalesData';
import './manualSales.css';

const today = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const get = type =>
    parts.find(part => part.type === type)?.value;

  return `${get('year')}-${get('month')}-${get('day')}`;
};

const formatKg = value =>
  Number(value).toLocaleString('en-PH', {
    maximumFractionDigits: 3
  });

const money = value =>
  Number(value).toLocaleString('en-PH', {
    style: 'currency',
    currency: 'PHP'
  });

export default function ManualSalesForm({
  onBusyChange
}) {
  const [date, setDate] = useState(today);
  const [ribeye, setRibeye] = useState('');
  const [wagyu, setWagyu] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);
  const [busy, setBusy] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  const products = [
    {
      code: 'ribeye',
      label: 'Ribeye Steak',
      quantity: ribeye,
      setter: setRibeye
    },
    {
      code: 'wagyu',
      label: 'Wagyu Cubes',
      quantity: wagyu,
      setter: setWagyu
    }
  ];

  const entries = products
    .filter(item => item.quantity !== '')
    .map(item => ({
      product: item.code,
      quantityKg: Number(item.quantity)
    }));

  const total = entries.reduce(
    (sum, item) => sum + item.quantityKg,
    0
  );

  function changeBusy(value) {
    setBusy(value);
    onBusyChange?.(!!value);
  }

  function invalidatePreview() {
    setPreview(null);
    setConfirmed(false);
    setError('');
    setSuccess(null);
  }

  function clearForm() {
    setDate(today());
    setRibeye('');
    setWagyu('');
    invalidatePreview();
  }

  async function handlePreview(event) {
    event.preventDefault();

    invalidatePreview();

    if (
      !date ||
      date < '2021-01-01' ||
      date > today()
    ) {
      setError('Select a valid sales date.');
      return;
    }

    if (!entries.length) {
      setError(
        'Enter the quantity for at least one product.'
      );
      return;
    }

    if (entries.some(item =>
      !Number.isSafeInteger(item.quantityKg) ||
      item.quantityKg < 0 ||
      item.quantityKg > 99999999999
    )) {
      setError('Please enter whole numbers only.');
      return;
    }

    changeBusy('preview');

    try {
      const result = await submitManualSales({
        action: 'preview',
        date,
        entries
      });

      setPreview(result);

    } catch (failure) {
      setError(failure.message);

    } finally {
      changeBusy('');
    }
  }

  async function handleSave() {
    if (!preview?.canSave || !confirmed || busy) {
      return;
    }

    setError('');
    changeBusy('commit');

    try {
      const result = await submitManualSales({
        action: 'commit',
        date: preview.date,
        entries: preview.entries.map(item => ({
          product: item.product,
          quantityKg: item.quantityKg
        })),
        previewKey: preview.previewKey,
        confirmed: true
      });

      setSuccess(result);
      setPreview(null);
      setConfirmed(false);
      setRibeye('');
      setWagyu('');

    } catch (failure) {
      setError(failure.message);
      setPreview(null);
      setConfirmed(false);

    } finally {
      changeBusy('');
    }
  }

  return (
    <div className="manual-sales">

      <form onSubmit={handlePreview}>

        <fieldset
          className="import-controls"
          disabled={!!busy}
        >

          <legend>Record Daily Sales</legend>

          <p className="manual-description">
            Record daily sales quantities directly
            without uploading a CSV or Excel file.
          </p>

          <label className="import-label">
            1. Sales Date

            <input
              type="date"
              value={date}
              min="2021-01-01"
              max={today()}
              required
              onChange={event => {
                setDate(event.target.value);
                invalidatePreview();
              }}
            />

          </label>

          <div>

            <span className="import-label">
              2. Quantity Sold
            </span>

            <div className="manual-product-grid">

              {products.map(item => (
                <div
                  key={item.code}
                  className="manual-product-card"
                >

                  <label>

                    <strong>{item.label}</strong>

                    <span className="manual-quantity-field">

                      <input
                        type="number"
                        min="0"
                        max="99999999999"
                        step="1"
                        placeholder="Enter quantity"
                        value={item.quantity}
                        onChange={event => {
                          const value =
                            event.target.value;

                          if (/^\d*$/.test(value)) {
                            item.setter(value);
                            invalidatePreview();
                          }
                        }}
                      />

                      <span>kg</span>

                    </span>

                  </label>

                </div>
              ))}

            </div>

            <small>
              Enter whole numbers only (1 pack = 1 kg).
              Enter 0 for confirmed zero sales.
              Leave blank to skip a product.
            </small>

          </div>

          <div className="manual-sales-total">

            <span>Total Quantity Sold</span>

            <strong>{formatKg(total)} kg</strong>

          </div>

          <p className="manual-sales-note">
            Sales revenue is automatically calculated
            using the applicable product price for
            the selected sales date.
          </p>

          <div className="import-actions">

            <button
              type="submit"
              className="import-primary"
              disabled={!entries.length || !!busy}
            >
              {busy === 'preview'
                ? 'Checking Sales...'
                : 'Preview Sales'}
            </button>

            <button
              type="button"
              onClick={clearForm}
              disabled={!!busy}
            >
              Clear
            </button>

          </div>

        </fieldset>

      </form>

      {error && (
        <div className="import-error" role="alert">
          {error}
        </div>
      )}

      {preview && (

        <section className="import-preview">

          <h2>Review Before Recording Sales</h2>

          <p>{preview.date} · Sucat hub</p>

          <div className="import-scroll">

            <table>

              <thead>
                <tr>
                  <th>Product</th>
                  <th>Quantity (kg)</th>
                  <th>Price per kg</th>
                  <th>Revenue</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>

                {preview.entries.map(item => (

                  <tr key={item.product}>

                    <td>{item.label}</td>

                    <td>
                      {formatKg(item.quantityKg)}
                    </td>

                    <td>
                      {money(item.pricePerKg)}

                      <br />

                      <small>
                        Effective {item.priceEffectiveDate}
                      </small>
                    </td>

                    <td>{money(item.revenuePhp)}</td>

                    <td>
                      {item.status === 'conflict'
                        ? 'Already recorded'
                        : 'Ready to save'}
                    </td>

                  </tr>

                ))}

              </tbody>

              <tfoot>

                <tr>

                  <th>Total</th>

                  <th>
                    {formatKg(preview.totalQuantityKg)} kg
                  </th>

                  <th>—</th>

                  <th>
                    {money(preview.totalRevenuePhp)}
                  </th>

                  <th>—</th>

                </tr>

              </tfoot>

            </table>

          </div>

          {preview.conflicts > 0 && (

            <div className="import-warning">

              <h3>Existing Sales Records Found</h3>

              {preview.entries
                .filter(item =>
                  item.status === 'conflict'
                )
                .map(item => (

                  <p key={item.product}>

                    <strong>{item.label}: </strong>

                    Existing quantity:
                    {' '}
                    {item.existingQuantity == null
                      ? 'Unknown'
                      : `${formatKg(
                          item.existingQuantity
                        )} kg`}

                    {' · '}

                    Entered quantity:
                    {' '}
                    {formatKg(item.quantityKg)} kg

                  </p>

                ))}

              <p>
                Sales already exist for this date.
                Existing records will not be overwritten.
                Use Correct Existing Sales Data under
                Import Sales if a correction is required.
              </p>

            </div>

          )}

          {preview.canSave && (

            <label className="import-confirm">

              <input
                type="checkbox"
                checked={confirmed}
                disabled={!!busy}
                onChange={event =>
                  setConfirmed(event.target.checked)
                }
              />

              I have reviewed the quantities and
              calculated revenue and confirm that
              these daily sales records are correct.

            </label>

          )}

          <div className="import-actions">

            <button
              type="button"
              className="import-primary"
              disabled={
                !preview.canSave ||
                !confirmed ||
                !!busy
              }
              onClick={handleSave}
            >
              {busy === 'commit'
                ? 'Saving Sales...'
                : 'Confirm and Save Sales'}
            </button>

            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                setPreview(null);
                setConfirmed(false);
              }}
            >
              Cancel Preview
            </button>

          </div>

        </section>

      )}

      {success && (

        <section
          className="import-success"
          role="status"
        >

          <h2>Sales Recorded Successfully</h2>

          <p>
            {success.savedRecords} daily sales record(s)
            saved for {success.date}.
          </p>

          <p>
            <strong>
              {formatKg(success.totalQuantityKg)} kg
            </strong>

            {' · '}

            <strong>
              {money(success.totalRevenuePhp)}
            </strong>
          </p>

          <p>
            Saved sales will be reflected in the sales
            report and inventory balances. Generate an
            updated forecast when required.
          </p>

          <div className="import-actions">

            <Link to="/dashboard">
              View Sales Report
            </Link>

            <Link to="/stocks">
              View Stocks
            </Link>

          </div>

        </section>

      )}

    </div>
  );
}
