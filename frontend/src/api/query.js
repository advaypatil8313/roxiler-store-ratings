export function queryPath(path, query) {
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    const normalized = typeof value === 'string' ? value.trim() : value;
    if (normalized !== '' && normalized != null)
      parameters.set(key, normalized);
  }
  const search = parameters.toString();
  return search ? `${path}?${search}` : path;
}
