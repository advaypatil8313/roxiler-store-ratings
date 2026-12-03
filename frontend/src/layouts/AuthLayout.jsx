import { Outlet } from 'react-router';
import { Brand } from '../components/Brand.jsx';

export function AuthLayout() {
  return (
    <div className="auth-layout">
      <header className="auth-header">
        <Brand />
      </header>
      <main id="main-content" className="auth-main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}

export function AuthCard({ title, children, footer }) {
  return (
    <section className="auth-card" aria-labelledby="auth-heading">
      <div className="auth-card-content">
        <h1 id="auth-heading">{title}</h1>
        {children}
      </div>
      <div className="auth-footer">{footer}</div>
    </section>
  );
}
