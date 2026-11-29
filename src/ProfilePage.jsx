import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { profileRequest } from './data/profileData';
import './profile.css';

const emptyPasswords = { currentPassword: '', password: '', confirmPassword: '' };
const byteLength = value => new TextEncoder().encode(value).length;

export default function ProfilePage() {
  const { user, onUserChange, onLogout } = useOutletContext();
  const [name, setName] = useState(user?.name || '');
  const [passwords, setPasswords] = useState(emptyPasswords);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState({});
  const [notice, setNotice] = useState({});
  const [reload, setReload] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError({});
    profileRequest(undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setName(result.user.name);
        onUserChange(result.user);
      }
    }).catch(failure => {
      if (!controller.signal.aborted) setError({ load: failure.message });
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload, onUserChange]);

  async function save(event, action) {
    event.preventDefault();
    if (saving.current || loading || error.load) return;
    setError({});
    setNotice({});
    if (action === 'name' && (!name.trim() || byteLength(name.trim()) > 150)) {
      return setError({ name: 'Enter a name up to 150 UTF-8 bytes.' });
    }
    if (action === 'password') {
      if (!passwords.currentPassword) return setError({ password: 'Enter your current password.' });
      if (byteLength(passwords.password) < 8 || byteLength(passwords.password) > 72) return setError({ password: 'Use a password between 8 and 72 bytes.' });
      if (passwords.password !== passwords.confirmPassword) return setError({ password: 'New passwords do not match.' });
    }
    saving.current = true;
    setBusy(action);
    try {
      const result = await profileRequest(action === 'name' ? { action, name: name.trim() } : { action, ...passwords });
      onUserChange(result.user);
      setName(result.user.name);
      if (action === 'password') setPasswords(emptyPasswords);
      setNotice({ [action]: result.message });
    } catch (failure) { setError({ [action]: failure.message }); }
    finally { saving.current = false; setBusy(''); }
  }

  const disabled = loading || Boolean(busy) || Boolean(error.load);
  return <div className="profile-page">
    <header className="profile-heading"><div><h1>Profile Settings</h1>
</div><button type="button" disabled={Boolean(busy)} onClick={onLogout}>Logout</button></header>
    {loading && <p role="status">Loading your profile…</p>}
    {error.load && <div role="alert" className="profile-error"><p>{error.load}</p><button type="button" onClick={() => setReload(value => value + 1)}>Try again</button></div>}
    
    <section className="profile-account-overview">

  <div className="profile-avatar">
    {user?.name?.trim().charAt(0).toUpperCase() || 'U'}
  </div>

  <div className="profile-account-details">
    <h2>{user?.name}</h2>
    <p>{user?.email}</p>

    <div className="profile-account-badges">
      <span className="profile-role">
        {user?.role === 'owner' ? 'Owner' : 'Staff'}
      </span>

      <span className="profile-active">
        Active
      </span>
    </div>
  </div>

</section>
    
    <div className="profile-cards">
      <section className="profile-card" aria-labelledby="profile-name-title"><h2 id="profile-name-title">Your name</h2><form onSubmit={event => save(event, 'name')}>
        <fieldset disabled={disabled}><label htmlFor="profile-name">Name</label><input id="profile-name" name="name" type="text" autoComplete="name" maxLength={150} required value={name} onChange={event => { setName(event.target.value); setError(previous => ({ ...previous, name: '' })); setNotice(previous => ({ ...previous, name: '' })); }}/><p className="profile-hint">Up to 150 UTF-8 bytes.</p><button type="submit">{busy === 'name' ? 'Saving…' : 'Save name'}</button></fieldset>
        {error.name && <p className="profile-error" role="alert">{error.name}</p>}{notice.name && <p className="profile-success" role="status">{notice.name}</p>}
      </form></section>
      <section className="profile-card" aria-labelledby="profile-password-title"><h2 id="profile-password-title">Change password</h2><form onSubmit={event => save(event, 'password')}>
        <fieldset disabled={disabled}>{[['currentPassword','Current password','current-password'],['password','New password','new-password'],['confirmPassword','Confirm new password','new-password']].map(([key, label, autoComplete]) => <div className="profile-field" key={key}><label htmlFor={`profile-${key}`}>{label}</label><input id={`profile-${key}`} name={key} type="password" autoComplete={autoComplete} required maxLength={72} value={passwords[key]} onChange={event => { setPasswords(previous => ({ ...previous, [key]: event.target.value })); setError(previous => ({ ...previous, password: '' })); setNotice(previous => ({ ...previous, password: '' })); }}/></div>)}<button type="submit">{busy === 'password' ? 'Updating…' : 'Change password'}</button></fieldset>
        {error.password && <p className="profile-error" role="alert">{error.password}</p>}{notice.password && <p className="profile-success" role="status">{notice.password}</p>}
      </form></section>
    </div>
  </div>;
}
