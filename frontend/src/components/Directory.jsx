import { Button } from './Button.jsx';
import { Pagination } from './DataTable.jsx';
import { EmptyState, ErrorState, LoadingState } from './Feedback.jsx';
import { FilterSelect, SearchField } from './Fields.jsx';

export function DirectoryFilters({ directory, fields, label = 'Filters' }) {
  const keys = fields.map(({ key }) => key);
  return (
    <section className="filters" aria-label={label}>
      {fields.map(({ key, label: fieldLabel, options, maxLength }) => {
        const props = {
          name: key,
          label: fieldLabel,
          value: directory.query[key] ?? '',
          onChange: (event) => directory.filter(key, event.target.value),
        };
        return options ? (
          <FilterSelect key={key} {...props} options={options} />
        ) : (
          <SearchField
            key={key}
            {...props}
            maxLength={maxLength}
            autoComplete="off"
          />
        );
      })}
      <Button
        className="clear-filters"
        onClick={() => directory.clear(keys)}
        disabled={!keys.some((key) => directory.query[key])}
      >
        Clear filters
      </Button>
    </section>
  );
}

export function DirectoryResults({
  directory,
  collection,
  empty,
  children,
  adjustablePageSize = true,
}) {
  if (directory.error)
    return <ErrorState message={directory.error} onRetry={directory.refresh} />;
  if (!directory.data) return <LoadingState>Loading results…</LoadingState>;

  const { pagination } = directory.data;
  const rows = directory.data[collection];
  return (
    <section className="directory-results" aria-busy={directory.busy}>
      {directory.busy && (
        <div className="refresh-status">
          <LoadingState>Updating results…</LoadingState>
        </div>
      )}
      {rows.length ? (
        children(rows)
      ) : (
        <EmptyState
          title={pagination.total ? 'No results on this page' : empty}
        />
      )}
      <Pagination
        {...pagination}
        busy={directory.busy}
        onPageChange={directory.onPageChange}
        onPageSizeChange={
          adjustablePageSize ? directory.onPageSizeChange : undefined
        }
      />
    </section>
  );
}
