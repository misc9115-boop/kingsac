import type { ReactNode } from 'react'
import { AuthProvider } from '../auth/AuthProvider'
import { StoreContext } from '../data/context'
import { supabaseStore } from '../data/supabaseStore'

// Cloud mode: Supabase login and database.
export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <StoreContext.Provider value={supabaseStore}>{children}</StoreContext.Provider>
    </AuthProvider>
  )
}
