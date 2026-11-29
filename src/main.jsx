import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import './styles.css';
import { Button, FormField } from './components';
import RegisterPage from './RegisterPage';
import DashboardPage from './DashboardPage';
import ImportDataPage from './ImportDataPage';
import StocksPage from './StocksPage';
import RecommendationPage from './RecommendationPage';
import DashboardLayout from './DashboardLayout';
import ForgotPasswordPage from './ForgotPasswordPage';
import SentimentPage from './SentimentPage';
import ProfilePage from './ProfilePage';
import ManageUsersPage from './ManageUsersPage';
import { getSession, loginAccount, logoutAccount } from './mockAuth';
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

    try {
      const user = await loginAccount(values.email, values.password);
      onLogin(user);
      navigate('/dashboard', { replace: true });
    } catch (failure) {
      setLoginError(failure.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  return <main className="page"><section className="login-card" aria-label="Sign in to South Steak Station"><div className="photo-panel" style={steakPhoto ? { backgroundImage: `url(${steakPhoto})` } : undefined} role="img" aria-label={steakPhoto ? "Grilled steak with herbs, served on a wooden board" : "Steak photograph placeholder"}/><div className="login-panel"><Brand/><form onSubmit={submit} noValidate><FormField label="Email" name="email" value={values.email} onChange={change} error={errors.email} autoComplete="username" disabled={loading}/><FormField label="Password" name="password" password value={values.password} onChange={change} error={errors.password} autoComplete="current-password" disabled={loading}/>{loginError && <p className="form-error" role="alert">{loginError}</p>}<div className="form-actions"><Button type="submit" disabled={loading} loading={loading}>{loading ? 'SIGNING IN' : 'LOGIN'}</Button><button type="button" className="text-button" onClick={() => navigate('/forgot-password')}>FORGOT PASSWORD?</button></div><div className="divider"/><Button type="button" className="create-button" onClick={() => navigate('/create-account')}>CREATE ACCOUNT</Button></form></div></section></main>;
}

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  async function checkSession() {
    setLoading(true);
    setSessionError('');
    try {
      setUser(await getSession());
    } catch (failure) {
      setSessionError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { checkSession(); }, []);

  useEffect(() => {
    const expire = () => setUser(null);
    window.addEventListener('south-steak-session-ended', expire);
    return () => window.removeEventListener('south-steak-session-ended', expire);
  }, []);

  async function logout() {
    if (signingOut) return;
    setSigningOut(true);
    setLogoutError('');
    try {
      await logoutAccount();
      setUser(null);
    } catch (failure) {
      setLogoutError(failure.message);
    } finally {
      setSigningOut(false);
    }
  }

  if (loading) return <main className="page"><p role="status">Checking your session…</p></main>;
  if (sessionError) return <main className="page"><section className="forgot-card"><p className="form-error" role="alert">{sessionError}</p><Button type="button" onClick={checkSession}>TRY AGAIN</Button></section></main>;

  return <BrowserRouter>
    {logoutError && <p className="form-error" role="alert">{logoutError}</p>}
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace/>}/>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace/> : <LoginPage onLogin={setUser}/>}/>
      <Route path="/create-account" element={user ? <Navigate to="/dashboard" replace/> : <RegisterPage/>}/>
      <Route path="/forgot-password" element={<ForgotPasswordPage onPasswordReset={() => setUser(null)}/>}/>
      <Route element={user ? <DashboardLayout onLogout={logout} user={user} onUserChange={setUser}/> : <Navigate to="/login" replace/>}>
        <Route path="/dashboard" element={<DashboardPage/>}/>
        <Route path="/import" element={<ImportDataPage/>}/>
        <Route path="/stocks" element={<StocksPage/>}/>
        <Route path="/recommendation" element={<RecommendationPage/>}/>
        <Route path="/sentiment" element={<SentimentPage/>}/>
        <Route path="/profile" element={<ProfilePage/>}/>
        <Route path ="/manage-users"element={user?.role === 'owner'? <ManageUsersPage/> : <Navigate to="/dashboard" replace/>}/></Route>
      <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace/>}/>
    </Routes>
  </BrowserRouter>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);

