import { useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/context.js';
import { pageTitle, workspaceFor } from '../auth/roles.js';
import { Brand } from '../components/Brand.jsx';
import { Button } from '../components/Button.jsx';
import { Notice } from '../components/Feedback.jsx';

export function AppLayout() {
  const { session, logout } = useAuth();
  const { pathname } = useLocation();
  const workspace = workspaceFor(session.user.role);
  const currentPath = pathname.replace(/\/+$/, '').toLowerCase();
  const allowedPage =
    currentPath === '/account/password' ||
    workspace.navigation.some(({ path }) => path === currentPath);
  const title = (allowedPage && pageTitle(pathname)) || workspace.title;
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');
  const menuToggle = useRef(null);

  async function signOut() {
    setLoggingOut(true);
    setError('');
    try {
      await logout();
    } catch (failure) {
      setError(failure.message);
      setLoggingOut(false);
    }
  }

  function closeMenuOnEscape(event) {
    if (event.key === 'Escape' && open) {
      setOpen(false);
      menuToggle.current?.focus();
    }
  }

  return (
    <div className="app-layout">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar" onKeyDown={closeMenuOnEscape}>
        <div className="sidebar-top">
          <Brand />
          <Button
            ref={menuToggle}
            className="menu-toggle"
            aria-expanded={open}
            aria-controls="workspace-navigation"
            onClick={() => setOpen(!open)}
          >
            Menu
          </Button>
        </div>
        <div
          className={`sidebar-content${open ? ' is-open' : ''}`}
          id="workspace-navigation"
        >
          <nav className="sidebar-nav" aria-label="Workspace">
            {workspace.navigation.map(({ path, label }) => (
              <NavLink key={path} to={path} end onClick={() => setOpen(false)}>
                {label}
              </NavLink>
            ))}
          </nav>
          <nav className="sidebar-account" aria-label="Account">
            <NavLink to="/account/password" end onClick={() => setOpen(false)}>
              Change password
            </NavLink>
            <Button
              className="sign-out"
              variant="quiet"
              onClick={signOut}
              disabled={loggingOut}
              aria-busy={loggingOut}
            >
              {loggingOut ? 'Signing out…' : 'Sign out'}
            </Button>
          </nav>
        </div>
      </aside>
      <div className="workspace">
        <header className="workspace-header">
          <h1>{title}</h1>
          <div className="account-summary">
            <strong title={session.user.name}>{session.user.name}</strong>
            <span title={session.user.email}>{session.user.email}</span>
          </div>
        </header>
        <main id="main-content" className="workspace-main" tabIndex={-1}>
          <Notice error>{error}</Notice>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
