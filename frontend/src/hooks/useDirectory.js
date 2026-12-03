import { useState } from 'react';
import { queryPath } from '../api/query.js';
import { useRemote } from './useRemote.js';

export function useDirectory(path, defaults = {}, enrich) {
  const [query, setQuery] = useState(() => ({
    page: 1,
    pageSize: 10,
    sortBy: 'name',
    sortOrder: 'asc',
    ...defaults,
  }));
  const result = useRemote(queryPath(path, query), enrich);

  return {
    ...result,
    query,
    filter: (key, value) =>
      setQuery((current) => ({ ...current, [key]: value, page: 1 })),
    clear: (keys) =>
      setQuery((current) => {
        const next = { ...current, page: 1 };
        for (const key of keys) delete next[key];
        return next;
      }),
    sorting: {
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      onSort: (sortBy, sortOrder) =>
        setQuery((current) => ({ ...current, sortBy, sortOrder, page: 1 })),
    },
    onPageChange: (page) => setQuery((current) => ({ ...current, page })),
    onPageSizeChange: (pageSize) =>
      setQuery((current) => ({ ...current, pageSize, page: 1 })),
  };
}
