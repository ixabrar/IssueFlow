import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useAuth } from '../AuthContext.jsx';
import { get } from '../api.js';

/**
 * Authenticated shell: top bar with navigation, the current user, and a
 * health indicator that polls the API so a stopped backend is obvious
 * instead of showing up as a wall of failed requests.
 */
export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [apiUp, setApiUp] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function ping() {
      try {
        await get('/api/health');
        if (!cancelled) setApiUp(true);
      } catch {
        if (!cancelled) setApiUp(false);
      }
    }

    ping();
    const id = setInterval(ping, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  function onLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="logo">IssueFlow</span>
          <span className={`pill ${apiUp ? 'pill--ok' : 'pill--bad'}`}>
            {apiUp ? 'API online' : 'API offline'}
          </span>
        </div>

        <nav className="topbar__nav">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/projects">Projects</NavLink>
        </nav>

        <div className="topbar__user">
          <span className="topbar__name" title={user.email}>
            {user.name}
          </span>
          <button type="button" className="btn btn--ghost" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>

      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
