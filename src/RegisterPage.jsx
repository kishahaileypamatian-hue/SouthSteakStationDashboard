import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, FormField, StationLogo } from './components';
import { registerAccount } from './mockAuth';

const assets = import.meta.glob('/public/register-steak.png', { eager: true, query: '?url', import: 'default' });
const photo = assets['/public/register-steak.png'];
const fields = [
  { name: 'name', label: 'Name', type: 'text', autoComplete: 'name' },
  { name: 'username', label: 'Username', type: 'text', autoComplete: 'username' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'password', label: 'Password', password: true, autoComplete: 'new-password' },
  { name: 'confirmPassword', label: 'Confirm Password', password: true, autoComplete: 'new-password' },
];

export default function RegisterPage() {
  const [values, setValues] = useState({ name: '', username: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  function change(event) {
    const { name, value } = event.target;
    setValues(previous => ({ ...previous, [name]: value }));
    setErrors(previous => ({ ...previous, [name]: '', ...(name === 'password' ? { confirmPassword: '' } : {}) }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    const nextErrors = {};
    for (const field of fields) {
      if (!values[field.name].trim()) nextErrors[field.name] = field.name === 'confirmPassword' ? 'Please confirm your password.' : `Please enter your ${field.label.toLowerCase()}.`;
    }
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) nextErrors.email = 'Please enter a valid email address.';
    if (values.password && (new TextEncoder().encode(values.password).length < 8 || new TextEncoder().encode(values.password).length > 72)) nextErrors.password = 'Use a password between 8 and 72 bytes.';
    if (values.confirmPassword.trim() && values.password !== values.confirmPassword) nextErrors.confirmPassword = 'Passwords do not match.';
    setErrors(nextErrors);
    setError('');
    if (Object.keys(nextErrors).length) {
      document.getElementById(Object.keys(nextErrors)[0])?.focus();
      return;
    }
    setLoading(true);
    try {
      await registerAccount(values);
      setSuccess(true);
      setValues({ name: '', username: '', email: '', password: '', confirmPassword: '' });
    } catch (failure) {
      setError(failure.message || 'Account creation failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return <main className="page register-page">
    <section className="register-card" aria-labelledby="register-title">
      <div className="register-panel">
        <header className="register-header">
          <StationLogo/>
          <h1 id="register-title">ACCOUNT CREATION</h1>
        </header>
        {success ? <div className="register-success" role="status"><h2>Account created!</h2><p>Your registration is saved. The owner must activate your account before you can log in.</p><Link className="button create-button" to="/login">LOG IN</Link></div> : <form onSubmit={submit} noValidate aria-label="Create account">
          {fields.map(field => <FormField key={field.name} {...field} value={values[field.name]} onChange={change} error={errors[field.name]} disabled={loading}/>)}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="divider"/>
          <Button type="submit" className="create-button" loading={loading} disabled={loading}>{loading ? 'CREATING ACCOUNT' : 'REGISTER'}</Button>
        </form>}
        <p className="login-return">Already have an account? <Link to="/login">Log in</Link></p>
      </div>
      <div className="photo-panel register-photo" style={photo ? { backgroundImage: `url(${photo})` } : undefined} role="img" aria-label={photo ? 'Seared steak bites in a pan' : 'Steak photograph placeholder'}/>
    </section>
  </main>;
}
