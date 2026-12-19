import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '../AuthContext.jsx';

/**
 * Wraps every authenticated route. Unauthenticated visitors are redirected
 * to /login with the current location stored in state, so after signing in
 * they land back where they were heading instead of always on the dashboard.
 */
export default function ProtectedRoute() {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
