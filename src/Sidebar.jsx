import { NavLink } from 'react-router-dom';
import { StationLogo } from './components';

const items = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { path: '/import', label: 'Import Data', icon: 'import' },
  { path: '/stocks', label: 'Stocks', icon: 'stocks' },
  { path: '/recommendation', label: 'Recommendation', icon: 'recommendation' },
  { path: '/sentiment', label: 'Sentiment Analysis', icon: 'sentiment' },
  { path: '/manage-users', label: 'Manage Users', icon: 'users', ownerOnly: true },
  { path: '/profile', label: 'Profile Settings', icon: 'profile' },
];

function NavigationIcon({ name }) {
  const shapes = {
    users: <><circle cx="11" cy="8" r="4"/><circle cx="22" cy="10" r="3"/><path d="M3 25v-3a8 8 0 0 1 16 0v3Z"/><path d="M21 16a6 6 0 0 1 6 6v3h-5"/></>,
    profile: <><circle cx="15" cy="9" r="5"/><path d="M5 27v-3a10 10 0 0 1 20 0v3Z"/></>,
    dashboard: <><rect x="2" y="4" width="26" height="20" rx="1"/><path d="M6 20v-5h3v5m3 0V10h3v10m4-10a5 5 0 1 0 5 5h-5Z"/><path d="M21 8v5h5a5 5 0 0 0-5-5Z"/></>,
    import: <><path d="M15 3v16m-6-6 6 6 6-6M4 19v8h22v-8"/></>,
    stocks: <><path d="M5 25V13h4v12m3-3V8h4v11m3-3V3h4v10"/><path d="m3 27 9-5 7-7 8-5m-6 0h6v6"/></>,
    recommendation: <><circle cx="9" cy="9" r="7"/><circle cx="22" cy="22" r="7"/><path d="M9 5v8m2-6H8a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3H7m15 5v8m2-6h-3a1.5 1.5 0 0 0 0 3h2m-5-19 5 2 3 5m0-5v5h-5M12 26l-5-2-3-5m0 5v-5h5"/></>,
    sentiment: <><path d="M3 5h17v12H9l-5 4v-4H3Zm10 16v4h9l5 3V14h-4M7 9h9M7 13h6"/><path d="m23 2 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/></>,
  };
  return <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>;
}

export default function Sidebar({ open, onNavigate, onLogout, user }) {
  return <aside id="dashboard-sidebar" className={`app-sidebar ${open ? 'is-open' : ''}`} aria-label="Sidebar">
    <nav aria-label="Main navigation">
      {items.filter(item => !item.ownerOnly || user?.role === 'owner').map(item => <NavLink key={item.path} to={item.path} end onClick={onNavigate} className={({ isActive }) => `sidebar-link ${isActive ? 'is-active' : ''}`}>
        <NavigationIcon name={item.icon}/><span className={item.icon === 'recommendation' ? 'long-label' : ''}>{item.label}</span>
      </NavLink>)}
    </nav>
    <div className="sidebar-logo"><StationLogo/></div>
  </aside>;
}
