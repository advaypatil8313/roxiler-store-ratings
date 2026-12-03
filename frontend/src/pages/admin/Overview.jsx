import { Link } from 'react-router';
import { ErrorState, LoadingState } from '../../components/Feedback.jsx';
import { Metrics } from '../../components/Metrics.jsx';
import { useRemote } from '../../hooks/useRemote.js';

export function AdminOverview() {
  const stats = useRemote('/api/admin/stats');
  return (
    <div className="page-stack">
      <section aria-label="Platform totals">
        {stats.error ? (
          <ErrorState message={stats.error} onRetry={stats.refresh} />
        ) : stats.busy ? (
          <LoadingState>Loading platform totals…</LoadingState>
        ) : (
          <Metrics
            items={[
              { label: 'Users', value: stats.data.totalUsers.toLocaleString() },
              {
                label: 'Stores',
                value: stats.data.totalStores.toLocaleString(),
              },
              {
                label: 'Ratings',
                value: stats.data.totalRatings.toLocaleString(),
              },
            ]}
          />
        )}
      </section>
      <nav className="page-actions" aria-label="Administration shortcuts">
        <Link className="button button-secondary" to="/admin/users">
          Manage users
        </Link>
        <Link className="button button-secondary" to="/admin/stores">
          Manage stores
        </Link>
      </nav>
    </div>
  );
}
