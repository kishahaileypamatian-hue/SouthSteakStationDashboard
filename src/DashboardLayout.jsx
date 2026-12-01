
import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import './dashboard.css';

export default function DashboardLayout({
  onLogout,
  user,
  onUserChange
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const toggle = useRef(null);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  function closeMenu() {
    setOpen(false);

    if (open) {
      toggle.current?.focus();
    }
  }

  function toggleSidebar() {
    setExpanded(previous => !previous);
  }

  return (
    <div
      className="dashboard-shell"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          if (open) {
            closeMenu();
          } else {
            setExpanded(false);
          }
        }
      }}
    >

      <div
        className={[
          'dashboard-frame',
          expanded
            ? 'sidebar-expanded'
            : 'sidebar-collapsed'
        ].join(' ')}
      >

        <header className="mobile-navigation">

          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-controls="dashboard-sidebar"
            onClick={() => setOpen(!open)}
          >

            <span aria-hidden="true">
              {open ? '×' : '☰'}
            </span>

            {open ? 'Close menu' : 'Open menu'}

          </button>

        </header>

        <Sidebar
          open={open}
          expanded={expanded}
          onToggle={toggleSidebar}
          onNavigate={closeMenu}
          onLogout={onLogout}
          user={user}
        />

        <main
          className="dashboard-content"
          aria-label={
            pathname === '/dashboard'
              ? 'Dashboard'
              : `${pathname.slice(1)} page`
          }
        >

          <Outlet
            context={{
              onLogout,
              user,
              onUserChange
            }}
          />

        </main>

      </div>

    </div>
  );
}

export function PlaceholderPage({ title }) {
  return (
    <section className="dashboard-placeholder">
      <h1>{title}</h1>
    </section>
  );
}
