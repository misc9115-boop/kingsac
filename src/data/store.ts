import type { Settings } from '../lib/settings'
import type { PracticeItem, Repertoire } from '../practice/types'
import type { GameAnalysis, GameRecord, MoveRecord, SyncState, TimeClass } from './types'

export interface ListGamesOptions {
  timeClass?: TimeClass
  limit?: number
  offset?: number
}

// Everything the screens read or write goes through this interface, so the
// same screens work in local mode (IndexedDB) and cloud mode (Supabase).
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

  // Puzzles and opening drills with their review state, keyed by item key.
  listPracticeItems(): Promise<PracticeItem[]>
  savePracticeItems(items: PracticeItem[]): Promise<void> // insert or replace by key
  deletePracticeItems(keys: string[]): Promise<void>
  getRepertoire(): Promise<Repertoire>
  saveRepertoire(repertoire: Repertoire): Promise<void>

  getSyncState(): Promise<SyncState>
  saveSyncState(state: SyncState): Promise<void>
}
