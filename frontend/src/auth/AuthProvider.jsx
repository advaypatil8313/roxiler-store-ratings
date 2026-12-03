import { useEffect, useMemo, useState } from 'react';
import { createAuthApi } from '../api/auth.js';
import { createApiClient } from '../api/client.js';
import { AuthContext } from './context.js';
import { workspaceFor } from './roles.js';

const loading = { status: 'loading' };
const signedOut = { status: 'signed-out' };

function activeSession(user) {
  if (!workspaceFor(user?.role))
    throw new Error('This account does not have an available workspace.');
  return { status: 'signed-in', user };
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loading);
  const [attempt, setAttempt] = useState(0);

  const api = useMemo(
    () =>
      createApiClient({
        onUnauthorized: () =>
          setSession((current) =>
            current.status === 'signed-in'
              ? { ...signedOut, notice: 'Your session ended. Sign in again.' }
              : current,
          ),
      }),
    [],
  );
  const auth = useMemo(() => createAuthApi(api), [api]);

  useEffect(() => {
    const controller = new AbortController();
    auth
      .me(controller.signal)
      .then(({ user }) => {
        if (!controller.signal.aborted) setSession(activeSession(user));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setSession(
          error.status === 401
            ? signedOut
            : { status: 'error', message: error.message },
        );
      });
    return () => controller.abort();
  }, [auth, attempt]);

  function retrySession() {
    setSession(loading);
    setAttempt((value) => value + 1);
  }

  async function login(values) {
    const { user } = await auth.login(values);
    setSession(activeSession(user));
  }

  async function logout() {
    await auth.logout();
    setSession(signedOut);
  }

  async function updatePassword(values) {
    await auth.updatePassword(values);
    setSession({
      ...signedOut,
      notice: 'Password changed. Sign in with your new password.',
    });
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        api,
        retrySession,
        login,
        register: auth.register,
        logout,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
