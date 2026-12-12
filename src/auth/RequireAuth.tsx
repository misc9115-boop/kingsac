import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './context'

// Wraps every screen except /login. Signed-out visitors are sent to /login,
// which returns them to the page they asked for after signing in.
// In local mode the user always counts as signed in.
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <p className="status">Loading…</p>
  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}
