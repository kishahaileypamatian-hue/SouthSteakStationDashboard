import { useEffect, useState } from 'react';
import {
  loadProductInformation,
  saveProductInformation
} from './data/productInformationData';
import './productInformation.css';

export default function ProductInformation() {
  const [products, setProducts] = useState([]);
  const [canEdit, setCanEdit] = useState(false);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadProductInformation()
      .then(result => {
        setProducts(result.products);
        setCanEdit(result.canEdit);
      })
      .catch(failure => setError(failure.message))
      .finally(() => setLoading(false));
  }, []);

  function change(field, value) {
    setEditing(previous => ({
      ...previous,
      [field]: value
    }));
  }

  function openEditor(product) {
    setMessage('');
    setError('');
    setEditing({
      ...product,
      shelf_life_days: product.shelf_life_days ?? '',
      storage_temperature: product.storage_temperature ?? '',
      storage_condition: product.storage_condition ?? '',
      storage_instructions: product.storage_instructions ?? '',
      shelf_life_source: product.shelf_life_source ?? ''
    });
  }

  async function save(event) {
    event.preventDefault();

    if (saving) return;

    setSaving(true);
    setError('');
    setMessage('');

    try {
      const result = await saveProductInformation(editing);
      setProducts(result.products);
      setCanEdit(result.canEdit);
      setMessage(result.message);
      setEditing(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      id="product-information"
      className="report-panel product-information quick-link-section"
    >
      <div className="product-info-heading">
        <h2>Product Information</h2>
        <p>
          View product shelf life and recommended storage conditions.
        </p>
      </div>

      {loading && <p>Loading product information...</p>}

      {message && (
        <p className="product-info-success" role="status">
          {message}
        </p>
      )}

      {error && !editing && (
        <p className="product-info-error" role="alert">
          {error}
        </p>
      )}

      <div className="product-info-grid">
        {products.map(product => (
          <article
            className="product-info-card"
            key={product.id}
          >
            <div className="product-info-card-heading">
              <h3>{product.name}</h3>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => openEditor(product)}
                >
                  Edit
                </button>
              )}
            </div>

            <dl>
              <div>
                <dt>Shelf Life</dt>
                <dd>
                  {product.shelf_life_days
                    ? `${product.shelf_life_days} days`
                    : 'Not yet specified'}
                </dd>
              </div>

              <div>
                <dt>Storage Temperature</dt>
                <dd>
                  {product.storage_temperature ||
                    'Not yet specified'}
                </dd>
              </div>

              <div>
                <dt>Storage Condition</dt>
                <dd>
                  {product.storage_condition ||
                    'Not yet specified'}
                </dd>
              </div>

              <div>
                <dt>Unit of Measurement</dt>
                <dd>{product.quantity_unit}</dd>
              </div>

              <div className="product-info-wide">
                <dt>Storage Instructions</dt>
                <dd>
                  {product.storage_instructions ||
                    'No additional instructions.'}
                </dd>
              </div>

              <div className="product-info-wide">
                <dt>Information Source</dt>
                <dd>
                  {product.shelf_life_source ||
                    'Awaiting supplier confirmation'}
                </dd>
              </div>
            </dl>
          </article>
        ))}
      </div>

      <p className="product-info-note">
        Shelf-life information is provided as a storage reference.
        Individual batch expiration dates are not monitored and
        are not included in inventory or replenishment computations.
      </p>

      {editing && (
        <div className="product-info-overlay">
          <section
            className="product-info-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-edit-title"
          >
            <div className="product-info-card-heading">
              <h2 id="product-edit-title">
                Edit Product Information
              </h2>

              <button
                type="button"
                disabled={saving}
                aria-label="Close editor"
                onClick={() => setEditing(null)}
              >
                ×
              </button>
            </div>

            <p>{editing.name}</p>

            {error && (
              <p className="product-info-error" role="alert">
                {error}
              </p>
            )}

            <form onSubmit={save}>
              <fieldset disabled={saving}>
                <label>
                  Shelf Life (days)
                  <input
                    type="number"
                    min="1"
                    max="36500"
                    step="1"
                    value={editing.shelf_life_days}
                    onChange={event =>
                      change('shelf_life_days', event.target.value)
                    }
                    placeholder="Enter number of days"
                  />
                </label>

                <label>
                  Storage Temperature
                  <input
                    maxLength={80}
                    value={editing.storage_temperature}
                    onChange={event =>
                      change('storage_temperature', event.target.value)
                    }
                    placeholder="Supplier-recommended temperature"
                  />
                </label>

                <label>
                  Storage Condition
                  <input
                    maxLength={100}
                    value={editing.storage_condition}
                    onChange={event =>
                      change('storage_condition', event.target.value)
                    }
                    placeholder="Frozen"
                  />
                </label>

                <label>
                  Storage Instructions
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={editing.storage_instructions}
                    onChange={event =>
                      change('storage_instructions', event.target.value)
                    }
                  />
                </label>

                <label>
                  Information Source
                  <input
                    maxLength={255}
                    required={editing.shelf_life_days !== ''}
                    value={editing.shelf_life_source}
                    onChange={event =>
                      change('shelf_life_source', event.target.value)
                    }
                    placeholder="Supplier or product label"
                  />
                </label>

                <div className="product-info-actions">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="product-info-primary"
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </fieldset>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}