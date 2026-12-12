import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from './context'
import { RequireAuth } from './RequireAuth'
import { Login } from '../pages/Login'

function renderAt(path: string, auth: Partial<AuthState>) {
  const value: AuthState = {
    mode: 'cloud',
    status: 'signedOut',
    email: null,
    signIn: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {}),
    ...auth,
  }
  const router = createMemoryRouter(
    [
      { path: '/login', element: <Login /> },
      {
        element: <RequireAuth />,
        children: [{ path: '/', element: <p>Private home</p> }],
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <AuthContext.Provider value={value}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return value
}

describe('RequireAuth', () => {
  it('sends a signed-out visitor to the login page', () => {
    renderAt('/', { status: 'signedOut' })
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText('Private home')).not.toBeInTheDocument()
  })

  it('shows the page to a signed-in user', () => {
    renderAt('/', { status: 'signedIn' })
    expect(screen.getByText('Private home')).toBeInTheDocument()
  })

  it('lets everyone in during local mode', () => {
    renderAt('/', { mode: 'local', status: 'signedIn' })
    expect(screen.getByText('Private home')).toBeInTheDocument()
  })

  it('waits while the session is still loading', () => {
    renderAt('/', { status: 'loading' })
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })
})

describe('Login', () => {
  it('signs in with the typed email and password', async () => {
    const auth = renderAt('/login', {})
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Email'), ' me@example.com ')
    await user.type(screen.getByLabelText('Password'), 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(auth.signIn).toHaveBeenCalledWith('me@example.com', 'secret-pass')
  })

  it('shows the error when sign-in fails', async () => {
    renderAt('/login', { signIn: vi.fn(async () => ({ error: 'Invalid login credentials' })) })
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Email'), 'me@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials')
  })

  it('skips the form when already signed in', () => {
    renderAt('/login', { status: 'signedIn' })
    expect(screen.getByText('Private home')).toBeInTheDocument()
  })
})
