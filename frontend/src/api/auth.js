export function createAuthApi(request) {
  return {
    me: (signal) => request('/api/auth/me', { signal, handleSession: false }),
    login: (body) =>
      request('/api/auth/login', {
        method: 'POST',
        body,
        handleSession: false,
      }),
    register: (body) =>
      request('/api/auth/signup', {
        method: 'POST',
        body,
        handleSession: false,
      }),
    updatePassword: (body) =>
      request('/api/auth/password', { method: 'PATCH', body }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
  };
}
