import type { Settings } from '../lib/settings'
import type { GameRecord, SyncState, TimeClass } from './types'

export interface ListGamesOptions {
  timeClass?: TimeClass
  limit?: number
  offset?: number
}

// Everything the screens read or write goes through this interface, so the
// same screens work in local mode (IndexedDB) and cloud mode (Supabase).
// Later phases add moves, mistakes, puzzles and drills here.
export interface DataStore {
  getSettings(): Promise<Settings | null>
  saveSettings(settings: Settings): Promise<void>

  // Adds games not already stored (matched by URL); returns how many were new.
  addGames(games: GameRecord[]): Promise<number>
  // Newest first.
  listGames(options?: ListGamesOptions): Promise<GameRecord[]>
  countGames(timeClass: TimeClass, since?: string): Promise<number>

  getSyncState(): Promise<SyncState>
  saveSyncState(state: SyncState): Promise<void>
}
