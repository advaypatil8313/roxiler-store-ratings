import { Button } from './Button.jsx';

export function DataTable({ caption, children }) {
  return (
    <>
      <p className="table-scroll-hint">Scroll the table to see more columns.</p>
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label={caption}
      >
        <table className="data-table">
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
    </>
  );
}

export function SortableHeader({ field, sortBy, sortOrder, onSort, children }) {
  const active = field === sortBy;
  return (
    <th
      scope="col"
      aria-sort={
        active ? (sortOrder === 'desc' ? 'descending' : 'ascending') : undefined
      }
    >
      <button
        type="button"
        className="sort-button"
        onClick={() =>
          onSort(field, active && sortOrder === 'asc' ? 'desc' : 'asc')
        }
      >
        {children}{' '}
        <span aria-hidden="true">
          {active ? (sortOrder === 'desc' ? '↓' : '↑') : '↕'}
        </span>
      </button>
    </th>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  busy = false,
}) {
  const last = Math.ceil(total / pageSize);
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);
  const range = !total
    ? '0 results'
    : start > total
      ? `0 of ${total} on this page`
      : `${start}–${end} of ${total}`;
  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="muted" aria-live="polite">
        {range}
      </span>
      <div>
        {onPageSizeChange && (
          <label className="page-size">
            <span>Rows per page</span>
            <select
              className="control"
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
            >
              {[5, 10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button
          disabled={busy || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          disabled={busy || page >= last}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
