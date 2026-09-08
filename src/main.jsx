import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import './styles.css';
import { Button, FormField } from './components';
import RegisterPage from './RegisterPage';
import DashboardPage from './DashboardPage';
import StocksPage from './StocksPage';
import RecommendationPage from './RecommendationPage';
import DashboardLayout, { PlaceholderPage } from './DashboardLayout';
import ForgotPasswordPage from './ForgotPasswordPage';
import { loginAccount } from './mockAuth';
const photos = import.meta.glob('/public/steak.jpg', { eager: true, query: '?url', import: 'default' });
const steakPhoto = photos['/public/steak.jpg'];

function Brand({ dashboard = false }) {
  return <header className="brand"><p>{dashboard ? 'YOUR TABLE IS READY' : 'WELCOME TO'}</p><h1>SOUTH STEAK STATION</h1></header>;
}

function LoginPage({ onLogin }) {
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const navigate = useNavigate();
  function change(event) {
    const { name, value } = event.target;
    setValues(previous => ({ ...previous, [name]: value }));
    setErrors(previous => ({ ...previous, [name]: '' }));
    setLoginError('');
  }
  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    const nextErrors = {};
    if (!values.email.trim()) nextErrors.email = 'Please enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) nextErrors.email = 'Please enter a valid email address.';
    if (!values.password.trim()) nextErrors.password = 'Please enter your password.';
    setErrors(nextErrors);
    setLoginError('');

    if (Object.keys(nextErrors).length) {
      document.getElementById(Object.keys(nextErrors)[0])?.focus();
      return;
    }
    setLoading(true);

    if (!await loginAccount(values.email, values.password)) {
      setLoginError('Email or password is incorrect. Please try again.');
      setLoading(false);
      return;
    }
    onLogin(values.email.trim());
    navigate('/dashboard', { replace: true });
  }
  return <main className="page"><section className="login-card" aria-label="Sign in to South Steak Station"><div className="photo-panel" style={steakPhoto ? { backgroundImage: `url(${steakPhoto})` } : undefined} role="img" aria-label={steakPhoto ? "Grilled steak with herbs, served on a wooden board" : "Steak photograph placeholder"}/><div className="login-panel"><Brand/><form onSubmit={submit} noValidate><FormField label="Email" name="email" value={values.email} onChange={change} error={errors.email} autoComplete="username" disabled={loading}/><FormField label="Password" name="password" password value={values.password} onChange={change} error={errors.password} autoComplete="current-password" disabled={loading}/>{loginError && <p className="form-error" role="alert">{loginError}</p>}<div className="form-actions"><Button type="submit" disabled={loading} loading={loading}>{loading ? 'SIGNING IN' : 'LOGIN'}</Button><button type="button" className="text-button" onClick={() => navigate('/forgot-password')}>FORGOT PASSWORD?</button></div><div className="divider"/><Button type="button" className="create-button" onClick={() => navigate('/create-account')}>CREATE ACCOUNT</Button></form></div></section><p className="demo-hint">Demo login: <span>demo@southsteak.com</span><span className="hint-separator"> / </span><span>Steak123!</span></p></main>;
}

function App() {
  const [email, setEmail] = useState('');
  return <BrowserRouter><Routes><Route path="/" element={<Navigate to="/login" replace/>}/><Route path="/login" element={email ? <Navigate to="/dashboard" replace/> : <LoginPage onLogin={setEmail}/>}/><Route path="/create-account" element={email ? <Navigate to="/dashboard" replace/> : <RegisterPage/>}/><Route path="/forgot-password" element={email ? <Navigate to="/dashboard" replace/> : <ForgotPasswordPage/>}/><Route element={email ? <DashboardLayout onLogout={() => setEmail('')}/> : <Navigate to="/login" replace/>}><Route path="/dashboard" element={<DashboardPage/>}/><Route path="/stocks" element={<StocksPage/>}/><Route path="/recommendation" element={<RecommendationPage/>}/><Route path="/sentiment" element={<PlaceholderPage title="Sentiment"/>}/></Route><Route path="*" element={<Navigate to={email ? '/dashboard' : '/login'} replace/>}/></Routes></BrowserRouter>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);

