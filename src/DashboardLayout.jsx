import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import './dashboard.css';

export default function DashboardLayout({ onLogout }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); }, [pathname]);

  function closeMenu() {
    setOpen(false);
    if (open) toggle.current?.focus();
  }

  return <div className="dashboard-shell" onKeyDown={event => {
    if (event.key === 'Escape' && open) closeMenu();
  }}>
    <div className="dashboard-frame">
      <header className="mobile-navigation"><button ref={toggle} type="button" aria-expanded={open} aria-controls="dashboard-sidebar" onClick={() => setOpen(!open)}><span aria-hidden="true">{open ? '×' : '☰'}</span>{open ? 'Close menu' : 'Open menu'}</button></header>
      <Sidebar open={open} onNavigate={closeMenu} onLogout={onLogout}/>
      <main className="dashboard-content" aria-label={pathname === '/dashboard' ? 'Dashboard' : `${pathname.slice(1)} page`}><Outlet context={{ onLogout }}/></main>
    </div>
  </div>;
}

export function PlaceholderPage({ title }) {
  return <section className="dashboard-placeholder"><h1>{title}</h1><p>This page is coming soon.</p></section>;
}
