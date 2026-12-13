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
  analysisVersion?: number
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

// Bumped when analysis stores something new; older analyses are redone.
// 2: replyLine, tactic tags and facts.
export const ANALYSIS_VERSION = 2

export type TacticTag =
  | 'allowed_mate'
  | 'missed_mate'
  | 'back_rank'
  | 'hung_piece'
  | 'missed_material'
  | 'allowed_fork'
  | 'missed_fork'
  | 'allowed_pin'
  | 'missed_pin'
  | 'allowed_skewer'
  | 'missed_skewer'
  | 'loses_material'
  | 'missed_win'
  | 'other'

export interface PieceOnSquare {
  piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
  square: string
}

// Board facts behind a mistake's tags; explanations are built from these.
export interface MistakeFacts {
  mateIn?: number
  lost?: PieceOnSquare & { gain: number } // what their best reply wins
  missed?: PieceOnSquare & { gain: number } // what my best move would have won
  forked?: PieceOnSquare[] // my pieces their reply attacks at once
  missedFork?: PieceOnSquare[]
  line?: { kind: 'pin' | 'skewer'; front: PieceOnSquare; back: PieceOnSquare }
  missedLine?: { kind: 'pin' | 'skewer'; front: PieceOnSquare; back: PieceOnSquare }
  // Material lost over their best line (SAN, starting with their reply).
  lineLoss?: { amount: number; line: string[] }
  // Material my best line would have won (SAN, starting with my move).
  lineWin?: { amount: number; line: string[] }
  // My move was a capture that their reply answers.
  tradedDown?: boolean
}

// Engine analysis of one game.
export interface GameAnalysis {
  version?: number // ANALYSIS_VERSION when it was made; missing = 1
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
  // Their best answer to my move (SAN), from the position after it.
  replyLine?: string[]
  winBefore: number // my win% before the move, 0-100
  winAfter: number
  cost: number // win% points lost (0 or more)
  label: MoveLabel
  phase: Phase
  clockLeftMs: number | null
  timeSpentMs: number | null
  // For inaccuracies, mistakes and blunders only.
  tags?: TacticTag[]
  facts?: MistakeFacts
}

export interface SyncState {
  // Archive months ("YYYY/MM") already fully imported. Only closed months
  // (before the current UTC month) are listed: their games never change.
  doneMonths: string[]
  lastSyncedAt: string | null
}
