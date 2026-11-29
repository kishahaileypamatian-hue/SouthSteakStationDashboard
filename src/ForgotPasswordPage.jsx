import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, FormField, StationLogo } from './components';
import { changePassword } from './mockAuth';

export default function ForgotPasswordPage({ onPasswordReset = () => {} }) {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [values, setValues] = useState({ email: searchParams.get('email') || '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  function change(event) {
    const { name, value } = event.target;
    setValues(previous => ({ ...previous, [name]: value }));
    setErrors(previous => ({ ...previous, [name]: '', ...(name === 'newPassword' ? { confirmPassword: '' } : {}) }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    const nextErrors = {};
    if (!values.email.trim()) nextErrors.email = 'Please enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) nextErrors.email = 'Please enter a valid email address.';
    if (!values.newPassword.trim()) nextErrors.newPassword = 'Please enter your new password.';
    if (values.newPassword && (new TextEncoder().encode(values.newPassword).length < 8 || new TextEncoder().encode(values.newPassword).length > 72)) nextErrors.newPassword = 'Use a password between 8 and 72 bytes.';
    if (!values.confirmPassword.trim()) nextErrors.confirmPassword = 'Please re-enter your new password.';
    else if (values.newPassword !== values.confirmPassword) nextErrors.confirmPassword = 'Passwords do not match.';
    setErrors(nextErrors);
    setError('');
    if (Object.keys(nextErrors).length) {
      document.getElementById(Object.keys(nextErrors)[0])?.focus();
      return;
    }
    setLoading(true);
    try {
      await changePassword(values.email, values.newPassword, token, values.confirmPassword);
      window.history.replaceState(null, '', window.location.pathname);
      onPasswordReset();
      setSuccess(true);
      setValues({ email: '', newPassword: '', confirmPassword: '' });
    } catch (failure) {
      setError(failure.message || 'Unable to change your password. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return <main className="page forgot-page">
    <section className="forgot-card" aria-labelledby="forgot-title">
      <meta name="referrer" content="no-referrer"/><header className="forgot-header"><StationLogo/><h1 id="forgot-title">FORGOT PASSWORD</h1></header>
      {success ? <div className="forgot-success" role="status"><h2>Password changed!</h2><p>Your password has been updated. You can now log in with your new password.</p></div> : !token ? <div className="forgot-success" role="status"><h2>Request a reset link</h2><p>Contact the restaurant owner to verify your account and obtain a password reset link.</p><p>Email delivery is not configured yet.</p></div> : <form onSubmit={submit} noValidate aria-label="Change password">
        <FormField label="Email" name="email" value={values.email} onChange={change} error={errors.email} autoComplete="username" disabled={loading}/>
        <FormField label="New Password" name="newPassword" password value={values.newPassword} onChange={change} error={errors.newPassword} autoComplete="new-password" disabled={loading}/>
        <FormField label="Re-enter New Password" name="confirmPassword" password value={values.confirmPassword} onChange={change} error={errors.confirmPassword} autoComplete="new-password" disabled={loading}/>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="divider"/>
        <Button className="create-button" type="submit" disabled={loading} loading={loading}>{loading ? 'CHANGING PASSWORD' : 'CHANGE PASSWORD'}</Button>
      </form>}
      <p className="login-return"><Link to="/login">Back to Login</Link></p>
    </section>
  </main>;
}
