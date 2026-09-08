import { useState } from 'react';

const logos = import.meta.glob('/public/logo.png', { eager: true, query: '?url', import: 'default' });

export function StationLogo() {
  const logo = logos['/public/logo.png'];
  return logo ? <img className="station-logo" src={logo} alt="South Steak Station"/> : <div className="station-logo logo-placeholder" aria-label="South Steak Station"><span>SOUTH STEAK</span><span>STATION</span></div>;
}

export function Button({ children, className = '', loading = false, ...props }) {
  return <button className={`button ${className}`} aria-busy={loading} {...props}>{loading && <span className="spinner" aria-hidden="true" />}{children}</button>;
}

function EyeIcon({ visible }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible && <path d="m3 3 18 18"/>}</svg>;
}

export function FormField({ label, name, error, password = false, type = 'email', ...props }) {
  const [visible, setVisible] = useState(false);
  return <div className="field">
    <label htmlFor={name}>{label}</label>
    <div className="input-wrap">
      <input id={name} name={name} type={password ? (visible ? 'text' : 'password') : type} required aria-invalid={Boolean(error)} aria-describedby={error ? `${name}-error` : undefined} className={password ? 'password-input' : ''} {...props}/>
      {password && <button type="button" className="password-toggle" disabled={props.disabled} aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(!visible)}><EyeIcon visible={visible}/></button>}
    </div>
    {error && <p className="field-error" id={`${name}-error`}>{error}</p>}
  </div>;
}
