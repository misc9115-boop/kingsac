import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './context'

// Wraps every screen except /login. Signed-out visitors are sent to /login,
// which returns them to the page they asked for after signing in.
export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <p className="status">Loading…</p>
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}
