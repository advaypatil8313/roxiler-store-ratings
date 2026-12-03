import { useEffect, useState } from 'react';
import { useAuth } from '../auth/context.js';

export function useRemote(path, enrich) {
  const { api } = useAuth();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: null });
  const key = `${path}:${revision}`;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const response = await api(path, { signal });
        const data = enrich ? await enrich(response, api, signal) : response;
        if (!signal.aborted) setResult({ key, data });
      } catch (error) {
        if (!signal.aborted) setResult({ key, error: error.message });
      }
    }

    load();
    return () => controller.abort();
  }, [api, enrich, key, path]);

  return {
    data: result.data,
    error: result.key === key ? result.error : undefined,
    busy: result.key !== key,
    refresh: () => setRevision((current) => current + 1),
  };
}
