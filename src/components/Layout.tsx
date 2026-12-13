import { NavLink, Outlet } from 'react-router'
import { useAuth } from '../auth/context'

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/sync', label: 'Sync' },
  { to: '/games', label: 'Games' },
  { to: '/openings', label: 'Openings' },
  { to: '/practice', label: 'Practice' },
  { to: '/progress', label: 'Progress' },
]

export function Layout() {
  const { mode, signOut } = useAuth()

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="kingsac home">
          king<span>sac</span>
        </NavLink>
        <nav className="tabbar" aria-label="Main">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="topbar-actions">
          <NavLink to="/tips">Tips</NavLink>
          <NavLink to="/settings">Settings</NavLink>
          {mode === 'cloud' ? (
            <button type="button" className="link-button" onClick={() => void signOut()}>
              Sign out
            </button>
          ) : (
            <span className="badge" title="No login; data is kept in this browser">
              Local
            </span>
          )}
        </div>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
