import type { ComponentType, ReactNode } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { routes } from './routes'

const router = createBrowserRouter(routes)

export default function App({ Providers }: { Providers: ComponentType<{ children: ReactNode }> }) {
  return (
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  )
}
