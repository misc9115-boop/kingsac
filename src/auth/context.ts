import { createContext, useContext } from 'react'

export type AppMode = 'local' | 'cloud'
export type AuthStatus = 'loading' | 'signedIn' | 'signedOut'

export interface AuthState {
  // local: no login, data in this browser. cloud: Supabase login and database.
  mode: AppMode
  status: AuthStatus
  email: string | null
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside an auth provider')
  return value
}
