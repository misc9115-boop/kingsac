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
  // My accuracy in this game (Lichess's formula, 0-100), once analysed.
  accuracy?: number | null
}

// An engine score. Exactly one of cp and mate is set; see MoveRecord for
// whose point of view it is from. mate > 0: that side mates in `mate`
// moves; mate < 0: it gets mated. A position that is already checkmate is
// stored as cp +CHECKMATE_CP (that side delivered mate) or -CHECKMATE_CP.
export const CHECKMATE_CP = 100000

export interface EngineScore {
  cp: number | null
  mate: number | null
}

export type MoveLabel = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'
export type Phase = 'opening' | 'middlegame' | 'endgame'

// Engine analysis of one game.
export interface GameAnalysis {
  gameUrl: string
  engine: string // e.g. "Stockfish 19 Lite WASM"
  depth: number
  analyzedAt: string
  // One score per position (start position first), from White's side.
  evals: EngineScore[]
  accuracy: number | null
}

// One move I played, with the engine's view of it. Scores are from my side.
export interface MoveRecord {
  gameUrl: string
  ply: number
  san: string
  uci: string
  fenBefore: string
  evalBefore: EngineScore
  evalAfter: EngineScore
  bestMove: string | null // UCI
  bestLine: string[] // SAN, starting with the best move
  winBefore: number // my win% before the move, 0-100
  winAfter: number
  cost: number // win% points lost (0 or more)
  label: MoveLabel
  phase: Phase
  clockLeftMs: number | null
  timeSpentMs: number | null
}

export interface SyncState {
  // Archive months ("YYYY/MM") already fully imported. Only closed months
  // (before the current UTC month) are listed: their games never change.
  doneMonths: string[]
  lastSyncedAt: string | null
}
