import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useAuth } from '../AuthContext.jsx';
import { get } from '../api.js';

/**
 * Authenticated shell: top bar with navigation, the current user, and a
 * health indicator that polls the API so a stopped backend shows as an
 * obvious banner instead of a stream of failed requests.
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
      <aside className="sidebar">
        <div className="sidebar__brand">
          <span className="logo__mark" aria-hidden="true">
            IF
          </span>
          <span className="logo">IssueFlow</span>
        </div>

        <nav className="sidebar__nav" aria-label="Main">
          <NavLink to="/" end>
            <span className="nav__icon" aria-hidden="true">
              📊
            </span>
            Dashboard
          </NavLink>
          <NavLink to="/projects">
            <span className="nav__icon" aria-hidden="true">
              📁
            </span>
            Projects
          </NavLink>
        </nav>

        <div className="sidebar__foot">
          <span className={`pill ${apiUp ? 'pill--ok' : 'pill--bad'}`}>
            {apiUp ? 'API online' : 'API offline'}
          </span>
          <span className="sidebar__name" title={user.email}>
            {user.name}
          </span>
          <button type="button" className="btn btn--ghost btn--onink" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
