import { createContext, useContext } from 'react'
import type { DataStore } from './store'

export const StoreContext = createContext<DataStore | null>(null)

export function useStore(): DataStore {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used inside a StoreContext provider')
  return value
}
