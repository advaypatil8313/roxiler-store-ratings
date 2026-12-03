const defaultApiUrl =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.DEV ? 'http://127.0.0.1:3000' : '');

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function createApiClient({
  baseUrl = defaultApiUrl,
  onUnauthorized,
} = {}) {
  const origin = baseUrl.replace(/\/+$/, '');

  return async function request(
    path,
    { method = 'GET', body, signal, handleSession = true } = {},
  ) {
    let response;
    try {
      response = await fetch(origin + path, {
        method,
        signal,
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw new ApiError('The server could not be reached. Try again.');
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const { message, code, details } = payload?.error ?? {};
      const error = new ApiError(
        message || 'Something went wrong. Try again.',
        { status: response.status, code, details },
      );
      if (
        handleSession &&
        response.status === 401 &&
        code !== 'INVALID_CREDENTIALS'
      )
        onUnauthorized?.();
      throw error;
    }
    if (!payload || !Object.hasOwn(payload, 'data'))
      throw new ApiError('The server returned an unexpected response.');
    return payload.data;
  };
}
