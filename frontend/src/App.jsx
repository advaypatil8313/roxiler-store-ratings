import { useEffect, useRef } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './auth/context.js';
import { pageTitle, workspaceFor } from './auth/roles.js';
import { ErrorState, LoadingState } from './components/Feedback.jsx';
import { AppLayout } from './layouts/AppLayout.jsx';
import { AuthLayout } from './layouts/AuthLayout.jsx';
import { AdminOverview } from './pages/admin/Overview.jsx';
import { AdminStores } from './pages/admin/Stores.jsx';
import { AdminUsers } from './pages/admin/Users.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { OwnerDashboard } from './pages/OwnerDashboard.jsx';
import { PasswordPage } from './pages/PasswordPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { UserStores } from './pages/UserStores.jsx';

function PublicOnly() {
  const { session } = useAuth();
  return session.user ? (
    <Navigate replace to={workspaceFor(session.user.role).path} />
  ) : (
    <Outlet />
  );
}

function PrivateOnly({ role }) {
  const { session } = useAuth();
  if (!session.user) return <Navigate replace to="/login" />;
  if (role && session.user.role !== role)
    return <Navigate replace to={workspaceFor(session.user.role).path} />;
  return <Outlet />;
}

function Home() {
  const { session } = useAuth();
  return (
    <Navigate replace to={workspaceFor(session.user?.role)?.path ?? '/login'} />
  );
}

export function App() {
  const { session, retrySession } = useAuth();
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const title = pageTitle(pathname);

  useEffect(() => {
    document.title = title ? `${title} | Store Ratings` : 'Store Ratings';
    if (pathname !== previousPath.current) {
      document.getElementById('main-content')?.focus({ preventScroll: true });
      previousPath.current = pathname;
    }
  }, [pathname, title]);

  if (session.status === 'loading' || session.status === 'error') {
    return (
      <main id="main-content" className="session-screen" tabIndex={-1}>
        {session.status === 'loading' ? (
          <LoadingState>Checking session…</LoadingState>
        ) : (
          <ErrorState message={session.message} onRetry={retrySession} />
        )}
      </main>
    );
  }

  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
      </Route>
      <Route element={<PrivateOnly />}>
        <Route element={<AppLayout />}>
          <Route element={<PrivateOnly role="ADMIN" />}>
            <Route path="/admin" element={<AdminOverview />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/stores" element={<AdminStores />} />
          </Route>
          <Route element={<PrivateOnly role="USER" />}>
            <Route path="/user" element={<UserStores />} />
          </Route>
          <Route element={<PrivateOnly role="STORE_OWNER" />}>
            <Route path="/owner" element={<OwnerDashboard />} />
          </Route>
          <Route path="/account/password" element={<PasswordPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
