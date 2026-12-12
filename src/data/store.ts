import type { Settings } from '../lib/settings'

// Everything the screens read or write goes through this interface, so the
// same screens work in local mode (IndexedDB) and cloud mode (Supabase).
// Later phases add games, moves, mistakes, puzzles and drills here.
export interface DataStore {
  getSettings(): Promise<Settings | null>
  saveSettings(settings: Settings): Promise<void>
}
