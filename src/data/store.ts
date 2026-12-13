import type { Settings } from '../lib/settings'
import type { GameAnalysis, GameRecord, MoveRecord, SyncState, TimeClass } from './types'

export interface ListGamesOptions {
  timeClass?: TimeClass
  limit?: number
  offset?: number
}

// Everything the screens read or write goes through this interface, so the
// same screens work in local mode (IndexedDB) and cloud mode (Supabase).
// Later phases add mistakes, puzzles and drills here.
export interface DataStore {
  getSettings(): Promise<Settings | null>
  saveSettings(settings: Settings): Promise<void>

  // Adds games not already stored (matched by URL); returns how many were new.
  addGames(games: GameRecord[]): Promise<number>
  getGame(url: string): Promise<GameRecord | null>
  // Newest first.
  listGames(options?: ListGamesOptions): Promise<GameRecord[]>
  countGames(timeClass: TimeClass, since?: string): Promise<number>

  // Stores one game's engine analysis and my moves, replacing any earlier
  // analysis of it, and marks the game analysed.
  saveAnalysis(analysis: GameAnalysis, moves: MoveRecord[]): Promise<void>
  getAnalysis(gameUrl: string): Promise<{ analysis: GameAnalysis; moves: MoveRecord[] } | null>
  // My moves across all analysed games, optionally only some labels.
  listMoves(options?: { labels?: MoveRecord['label'][] }): Promise<MoveRecord[]>

  getSyncState(): Promise<SyncState>
  saveSyncState(state: SyncState): Promise<void>
}
