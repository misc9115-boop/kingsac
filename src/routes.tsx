import { Navigate, type RouteObject } from 'react-router'
import { RequireAuth } from './auth/RequireAuth'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { SettingsPage } from './pages/SettingsPage'
import { ProgressPage } from './pages/ProgressPage'
import { PracticePage } from './pages/PracticePage'
import { DashboardPage } from './pages/DashboardPage'
import { OpeningsPage } from './pages/OpeningsPage'
import { LichessCallback } from './pages/LichessCallback'
import { SyncPage } from './pages/SyncPage'
import { GamesPage } from './pages/GamesPage'
import { ReviewPage } from './pages/ReviewPage'
import { ErrorPage } from './pages/ErrorPage'
import { TipPage, TipsPage } from './pages/TipsPage'

export const routes: RouteObject[] = [
  { path: '/login', element: <Login /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          {
            // A crash in one screen shows inside the frame, with the tab bar.
            errorElement: <ErrorPage />,
            children: [
              { index: true, element: <DashboardPage /> },
              { path: 'sync', element: <SyncPage /> },
              { path: 'games', element: <GamesPage /> },
              { path: 'review', element: <ReviewPage /> },
              { path: 'openings', element: <OpeningsPage /> },
              { path: 'lichess-callback', element: <LichessCallback /> },
              { path: 'practice', element: <PracticePage /> },
              { path: 'progress', element: <ProgressPage /> },
              { path: 'settings', element: <SettingsPage /> },
              { path: 'tips', element: <TipsPage /> },
              { path: 'tips/:id', element: <TipPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]
