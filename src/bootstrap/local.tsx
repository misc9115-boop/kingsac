import type { ReactNode } from 'react'
import { AuthContext, type AuthState } from '../auth/context'
import { StoreContext } from '../data/context'
import { createLocalStore } from '../data/localStore'

const localAuth: AuthState = {
  mode: 'local',
  status: 'signedIn',
  email: null,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
}

const store = createLocalStore()

// Local mode: no login, everything stored in this browser.
export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthContext.Provider value={localAuth}>
      <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
    </AuthContext.Provider>
  )
}
