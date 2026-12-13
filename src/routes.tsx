import { Navigate, type RouteObject } from 'react-router'
import { RequireAuth } from './auth/RequireAuth'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { SettingsPage } from './pages/SettingsPage'
import { Dashboard, Openings, Practice, Progress } from './pages/Placeholders'
import { SyncPage } from './pages/SyncPage'
import { GamesPage } from './pages/GamesPage'
import { ReviewPage } from './pages/ReviewPage'

export const routes: RouteObject[] = [
  { path: '/login', element: <Login /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <Dashboard /> },
          { path: 'sync', element: <SyncPage /> },
          { path: 'games', element: <GamesPage /> },
          { path: 'review', element: <ReviewPage /> },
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
