export type TimeClass = 'blitz' | 'rapid' | 'daily'
export const TIME_CLASSES: readonly TimeClass[] = ['blitz', 'rapid', 'daily']

export type GameResult = 'win' | 'draw' | 'loss'
export type Color = 'white' | 'black'

// One of my chess.com games, as stored.
export interface GameRecord {
  url: string
  timeClass: TimeClass
  timeControl: string
  endTime: string // ISO 8601, UTC
  rated: boolean
  myColor: Color
  myRating: number | null
  oppName: string
  oppRating: number | null
  result: GameResult
  // chess.com's result code for the side that did not win (for example
  // "checkmated", "resigned", "timeout"), or the draw reason.
  termination: string
  eco: string | null
  openingName: string | null
  pgn: string
  moveCount: number // half-moves
  analyzedAt: string | null
}

export interface SyncState {
  // Archive months ("YYYY/MM") already fully imported. Only closed months
  // (before the current UTC month) are listed: their games never change.
  doneMonths: string[]
  lastSyncedAt: string | null
}
