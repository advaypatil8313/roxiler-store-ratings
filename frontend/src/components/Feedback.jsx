import { Button } from './Button.jsx';

export function Notice({ children, error = false }) {
  if (!children) return null;
  return (
    <div
      className={`notice${error ? ' notice-error' : ''}`}
      role={error ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}

export function LoadingState({ children = 'Loading…' }) {
  return (
    <p className="muted" role="status">
      {children}
    </p>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty-state">
      {title && <h2>{title}</h2>}
      {children && <p>{children}</p>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="state-panel">
      <Notice error>{message}</Notice>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}
