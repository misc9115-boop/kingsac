import { Navigate, type RouteObject } from 'react-router'
import { RequireAuth } from './auth/RequireAuth'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { SettingsPage } from './pages/SettingsPage'
import { Dashboard, Games, Openings, Practice, Progress, Sync } from './pages/Placeholders'

export const routes: RouteObject[] = [
  { path: '/login', element: <Login /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <Dashboard /> },
          { path: 'sync', element: <Sync /> },
          { path: 'games', element: <Games /> },
          { path: 'openings', element: <Openings /> },
          { path: 'practice', element: <Practice /> },
          { path: 'progress', element: <Progress /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]
