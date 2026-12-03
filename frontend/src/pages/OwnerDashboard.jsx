import { DataTable, SortableHeader } from '../components/DataTable.jsx';
import { DirectoryResults } from '../components/Directory.jsx';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/Feedback.jsx';
import { Metrics } from '../components/Metrics.jsx';
import { RatingDisplay } from '../components/Rating.jsx';
import { useDirectory } from '../hooks/useDirectory.js';
import { useRemote } from '../hooks/useRemote.js';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function RatingTime({ value }) {
  return (
    <time dateTime={value} title={value}>
      {dateFormat.format(new Date(value))}
    </time>
  );
}

function Reviewers() {
  const directory = useDirectory('/api/owner/ratings', {
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  return (
    <section className="page-stack" aria-labelledby="reviewers-heading">
      <h2 id="reviewers-heading" className="section-heading">
        Reviewers
      </h2>
      <DirectoryResults
        directory={directory}
        collection="ratings"
        empty="No ratings yet"
      >
        {(ratings) => (
          <DataTable caption="Store reviewers">
            <thead>
              <tr>
                <SortableHeader field="name" {...directory.sorting}>
                  Reviewer name
                </SortableHeader>
                <SortableHeader field="email" {...directory.sorting}>
                  Email
                </SortableHeader>
                <SortableHeader field="score" {...directory.sorting}>
                  Score
                </SortableHeader>
                <SortableHeader field="createdAt" {...directory.sorting}>
                  Submitted
                </SortableHeader>
                <th scope="col">Updated</th>
              </tr>
            </thead>
            <tbody>
              {ratings.map((rating) => (
                <tr key={rating.id}>
                  <th scope="row">{rating.name}</th>
                  <td>{rating.email}</td>
                  <td>
                    <RatingDisplay value={rating.score} />
                  </td>
                  <td>
                    <RatingTime value={rating.createdAt} />
                  </td>
                  <td>
                    <RatingTime value={rating.updatedAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </DirectoryResults>
    </section>
  );
}

export function OwnerDashboard() {
  const dashboard = useRemote('/api/owner/dashboard');
  if (dashboard.error)
    return <ErrorState message={dashboard.error} onRetry={dashboard.refresh} />;
  if (!dashboard.data) return <LoadingState>Loading your store…</LoadingState>;
  const { store } = dashboard.data;
  if (!store)
    return (
      <EmptyState title="No store assigned">
        An administrator can assign a store to this account.
      </EmptyState>
    );

  return (
    <div className="page-stack">
      <section className="store-summary" aria-labelledby="store-name">
        <div className="store-identity">
          <h2 id="store-name" className="section-heading">
            {store.name}
          </h2>
          <p className="muted">{store.address}</p>
        </div>
        <Metrics
          items={[
            {
              label: 'Average rating',
              value: <RatingDisplay value={store.averageRating} />,
            },
            { label: 'Ratings', value: store.ratingCount.toLocaleString() },
          ]}
        />
      </section>
      <Reviewers />
    </div>
  );
}
