import { useEffect, useState, useRef } from 'react';
import { useOutletContext, Navigate } from 'react-router-dom';
import { usersRequest } from './data/usersData';
import './manageUsers.css';

const actionLabels = {
  approve: 'Approve Account',
  reject: 'Reject Registration',
  deactivate: 'Deactivate Account',
  reactivate: 'Reactivate Account',
  promote: 'Upgrade to Owner',
  demote: 'Downgrade to Staff',
  'reset-link': 'Generate Reset Link',
  delete: 'Delete Permanently',
};

const actionDescriptions = {
  approve: 'This user will be allowed to sign in to the system.',
  reject: 'This registration will be rejected and access will remain disabled.',
  deactivate: 'This user will no longer be allowed to access the system.',
  reactivate: 'This user will regain access to the system.',
  promote: 'This user will receive full owner-level permissions, including the ability to manage other accounts.',
  demote: 'This user will lose owner-level permissions and retain staff access.',
  'reset-link': 'Generate a private password reset link valid for 30 minutes.',
  delete: 'This account will be permanently deleted. Its username and email will become available for future registration. This action cannot be undone.',
};

export default function ManageUsersPage() {
  const { user } = useOutletContext();

  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState('');
  const [password, setPassword] = useState('');
  const [modalError, setModalError] = useState('');
  const [resetLink, setResetLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [reload, setReload] = useState(0);

  const saving = useRef(false);

  useEffect(() => {
    if (user?.role !== 'owner') return;

    const controller = new AbortController();

    setLoading(true);
    setError('');

    usersRequest(undefined, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) {
          setUsers(result.users || []);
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
  }, [reload, user?.role]);

  const totalUsers = users.length;

  const activeUsers = users.filter(
    item => item.status === 'active'
  ).length;

  const pendingUsers = users.filter(
    item => item.status === 'pending'
  ).length;

  const disabledUsers = users.filter(
    item => item.status === 'disabled'
  ).length;

  const filteredUsers = users.filter(item => {
    const query = search.trim().toLowerCase();

    const matchesSearch = [
      item.name,
      item.username,
      item.email,
      item.role,
    ].some(value =>
      String(value || '').toLowerCase().includes(query)
    );

    const matchesFilter =
      filter === 'all' ||
      item.status === filter ||
      item.role === filter;

    return matchesSearch && matchesFilter;
  });

  function openAction(account, selectedAction) {
    setSelected(account);
    setAction(selectedAction);
    setPassword('');
    setModalError('');
    setResetLink('');
    setCopied(false);
    setNotice('');
  }

  function closeAction() {
    if (saving.current) return;

    setSelected(null);
    setAction('');
    setPassword('');
    setModalError('');
    setResetLink('');
    setCopied(false);
  }

  async function confirmAction(event) {
    event.preventDefault();

    if (!selected || saving.current) return;

    if (
  (action === 'promote' ||
   action === 'demote' ||
action === 'delete' ||
   selected.role === 'owner') &&
  !password
) {
      setModalError('Enter your current owner password.');
      return;
    }

    saving.current = true;
    setBusy(true);
    setModalError('');

    try {
      const payload = {
        action,
        userId: String(selected.id),
      };

        if (
        action === 'promote' ||
        action === 'demote' ||
action === 'delete' ||
        selected.role === 'owner'
        ) {
        payload.currentPassword = password;
        }

      const result = await usersRequest(payload);

      setPassword('');
      setNotice(result.message);

      if (action === 'reset-link') {
        setResetLink(result.resetLink || '');
      } else {
        setSelected(null);
        setAction('');
        setReload(value => value + 1);
      }
    } catch (failure) {
      setModalError(failure.message);
      setPassword('');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function copyResetLink() {
    try {
      await navigator.clipboard.writeText(resetLink);
      setCopied(true);
    } catch {
      setModalError(
        'Unable to copy automatically. Select and copy the link manually.'
      );
    }
  }

  function renderActions(account) {
    if (String(account.id) === String(user.id)) {
    return (
        <span className="mu-protected">
        Current account
        </span>
    );
    }

    if (account.role === 'owner') {
    return (
        <>
        <button
            className="mu-primary"
            onClick={() => openAction(account, 'demote')}
        >
            Downgrade to Staff
        </button>

        {account.status === 'active' && (
            <>
            <button
                className="mu-secondary"
                onClick={() => openAction(account, 'reset-link')}
            >
                Reset Password
            </button>

            <button
                className="mu-danger"
                onClick={() => openAction(account, 'deactivate')}
            >
                Deactivate
            </button>
            </>
        )}

        {account.status === 'disabled' && (
            <button
            className="mu-primary"
            onClick={() => openAction(account, 'reactivate')}
            >
            Reactivate
            </button>
        )}
        </>
    );
    }

    if (account.status === 'pending') {
      return (
        <>
          <button
            className="mu-primary"
            onClick={() => openAction(account, 'approve')}
          >
            Approve
          </button>

          <button
            className="mu-danger"
            onClick={() => openAction(account, 'reject')}
          >
            Reject
          </button>
        </>
      );
    }

  if (account.status === 'disabled') {
    return (
      <>
        <button
          type="button"
          className="mu-primary"
          onClick={() => openAction(account, 'reactivate')}
        >
          Reactivate
        </button>

        <button
          type="button"
          className="mu-danger"
          onClick={() => openAction(account, 'delete')}
        >
          Delete
        </button>
      </>
    );
  }

    if (account.status === 'active') {
      return (
        <>
          <button
            className="mu-primary"
            onClick={() => openAction(account, 'promote')}
          >
            Upgrade to Owner
          </button>

          <button
            className="mu-secondary"
            onClick={() => openAction(account, 'reset-link')}
          >
            Reset Password
          </button>

          <button
            className="mu-danger"
            onClick={() => openAction(account, 'deactivate')}
          >
            Deactivate
          </button>
        </>
      );
    }

    return null;
  }

  if (user?.role !== 'owner') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="manage-users-page">

      <header className="mu-heading">
        <div>
          <h1>Manage Users</h1>
        </div>

        <button
          className="mu-secondary"
          disabled={loading || busy}
          onClick={() => {
            setNotice('');
            setReload(value => value + 1);
          }}
        >
          Refresh
        </button>
      </header>

      <div className="mu-summary">

        {[
          ['Total Users', totalUsers, 'total'],
          ['Active Users', activeUsers, 'active'],
          ['Pending Approval', pendingUsers, 'pending'],
          ['Disabled Users', disabledUsers, 'disabled'],
        ].map(([label, count, type]) => (
          <div
            className={`mu-summary-card mu-summary-${type}`}
            key={type}
          >
            <span>{label}</span>
            <strong>
              {loading || error ? '—' : count}
            </strong>
          </div>
        ))}

      </div>

      {notice && (
        <div className="mu-success" role="status">
          {notice}
        </div>
      )}

      {error && (
        <div className="mu-error" role="alert">
          {error}
        </div>
      )}

      <section className="mu-panel">

        <div className="mu-panel-heading">
          <h2>Registered Accounts</h2>

          <span>
            {loading || error
              ? '—'
              : `${filteredUsers.length} accounts`}
          </span>
        </div>

        <div className="mu-toolbar">

          <input
            type="search"
            aria-label="Search users"
            placeholder="Search name, username or email..."
            value={search}
            onChange={event => setSearch(event.target.value)}
          />

          <select
            aria-label="Filter accounts"
            value={filter}
            onChange={event => setFilter(event.target.value)}
          >
            <option value="all">All Users</option>
            <option value="pending">Pending Approval</option>
            <option value="active">Active Users</option>
            <option value="disabled">Disabled Users</option>
            <option value="owner">Owners</option>
            <option value="staff">Staff</option>
          </select>

        </div>

        {loading ? (
          <div className="mu-empty" role="status">
            Loading registered accounts...
          </div>
        ) : error ? (
          <div className="mu-empty">
            Unable to load registered accounts.
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="mu-empty">
            No matching accounts found.
          </div>
        ) : (
          <div className="mu-table-wrapper">

            <table className="mu-table">

              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>

                {filteredUsers.map(account => (
                  <tr key={account.id}>

                    <td>
                      <div className="mu-user">

                        <div className="mu-avatar">
                          {account.name
                            ?.trim()
                            .charAt(0)
                            .toUpperCase() || 'U'}
                        </div>

                        <div>
                          <strong>{account.name}</strong>
                          <small>@{account.username}</small>
                        </div>

                      </div>
                    </td>

                    <td>{account.email}</td>

                    <td>
                      <span className={`mu-role ${account.role}`}>
                        {account.role === 'owner'
                          ? 'Owner'
                          : 'Staff'}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`mu-status ${account.status}`}
                      >
                        {account.status === 'pending'
                          ? 'Pending'
                          : account.status === 'active'
                            ? 'Active'
                            : 'Disabled'}
                      </span>
                    </td>

                    <td>
                      <div className="mu-actions">
                        {renderActions(account)}
                      </div>
                    </td>

                  </tr>
                ))}

              </tbody>
            </table>

          </div>
        )}

      </section>

      {selected && (
        <div className="mu-modal-overlay">

          <section
            className="mu-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mu-modal-title"
          >

            <h2 id="mu-modal-title">
              {actionLabels[action]}
            </h2>

            <p>{actionDescriptions[action]}</p>

            <div className="mu-selected-user">
              <strong>{selected.name}</strong>
              <span>{selected.email}</span>
            </div>

            {modalError && (
              <div className="mu-error" role="alert">
                {modalError}
              </div>
            )}

            {resetLink ? (
              <div className="mu-reset-result">

                <p>
                  Share this link privately with the verified
                  account holder. It expires in 30 minutes.
                </p>

                <textarea
                  aria-label="Password reset link"
                  readOnly
                  value={resetLink}
                  onFocus={event => event.target.select()}
                />

                <div className="mu-modal-actions">

                  <button
                    className="mu-secondary"
                    onClick={closeAction}
                  >
                    Close
                  </button>

                  <button
                    className="mu-primary"
                    onClick={copyResetLink}
                  >
                    {copied ? 'Copied!' : 'Copy Reset Link'}
                  </button>

                </div>

              </div>
            ) : (
              <form onSubmit={confirmAction}>

                {(action === 'promote' ||
  action === 'demote' ||
action === 'delete' ||
  selected.role === 'owner') && (
                  <div className="mu-password-field">

                    <label htmlFor="mu-owner-password">
                      Confirm your current password
                    </label>

                    <input
                      id="mu-owner-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      maxLength={72}
                      required
                      disabled={busy}
                      onChange={event =>
                        setPassword(event.target.value)
                      }
                    />

                    <small>
                    Password confirmation is required for
                    sensitive administrative actions.
                    </small>

                  </div>
                )}

                <div className="mu-modal-actions">

                  <button
                    type="button"
                    className="mu-secondary"
                    disabled={busy}
                    onClick={closeAction}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className={
                      ['reject', 'deactivate', 'delete'].includes(action)
                        ? 'mu-danger'
                        : 'mu-primary'
                    }
                    disabled={busy}
                  >
                    {busy
                      ? 'Processing...'
                      : actionLabels[action]}
                  </button>

                </div>

              </form>
            )}

          </section>
        </div>
      )}

    </div>
  );
}