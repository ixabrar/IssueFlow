import { createContext, useContext, useEffect, useState } from 'react';

import { get, post, setToken, getToken } from './api.js';

const AuthContext = createContext(null);

/**
 * Holds the signed-in user for the whole app.
 *
 * On first load it asks `/api/auth/me` for the profile behind any stored
 * token. That single call also tells us whether an old token has expired,
 * which keeps the header and the route guards correct after a server restart.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initialising, setInitialising] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function restore() {
      if (!getToken()) {
        setInitialising(false);
        return;
      }
      try {
        const data = await get('/api/auth/me');
        if (!cancelled) setUser(data.user);
      } catch {
        // Token invalid or expired — api() has already cleared it.
      } finally {
        if (!cancelled) setInitialising(false);
      }
    }

    restore();
    return () => {
      cancelled = true;
    };
  }, []);

  async function login(email, password) {
    const data = await post('/api/auth/login', { email, password });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }

  async function register(name, email, password) {
    const data = await post('/api/auth/register', { name, email, password });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }

  function logout() {
    setToken(null);
    setUser(null);
  }

  const value = { user, initialising, login, register, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
