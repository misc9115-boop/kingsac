import type { Color, TacticTag } from '../data/types'

// One thing to practise, with its spaced-repetition state. The key stays the
// same when games are re-analysed, so progress is kept:
//   mine:<game URL>#<ply>   a position from one of my games (find the better move)
//   lichess:<puzzle id>     a Lichess puzzle
//   line:<moves>            an opening line from my repertoire
export type PracticeKind = 'mine' | 'lichess' | 'line'

export interface Puzzle {
  fen: string // the position I have to move in
  lastMove: string | null // UCI of the move that led to it, for highlighting
  // UCI moves: mine, their reply, mine, ... For my own positions this is the
  // engine's best line; only the first move has to be found.
  solution: string[]
  themes: string[] // Lichess themes, or my tactic tags
  rating: number | null // Lichess puzzle rating
  // For my own positions.
  gameUrl?: string
  ply?: number
  played?: string // SAN of the move I played in the game
  winBefore?: number // my win% with the best move
  tags?: TacticTag[]
}

export interface DrillLine {
  slot: RepertoireSlot
  name: string
  eco: string
  moves: string[] // SAN from the starting position
}

export interface PracticeItem {
  key: string
  kind: PracticeKind
  createdAt: string
  box: number // 0 = new or just failed; higher = known longer
  dueAt: string
  attempts: number
  solved: number
  lastResult: 'solved' | 'failed' | null
  lastSeenAt: string | null
  firstSeenAt: string | null
  puzzle?: Puzzle
  line?: DrillLine
}

// The three repertoire slots: my White games, and my Black games against
// 1.e4 and against 1.d4.
export type RepertoireSlot = 'white' | 'black_e4' | 'black_d4'

export const SLOT_COLOR: Record<RepertoireSlot, Color> = { white: 'white', black_e4: 'black', black_d4: 'black' }

export const SLOT_TITLE: Record<RepertoireSlot, string> = {
  white: 'As White',
  black_e4: 'As Black against 1.e4',
  black_d4: 'As Black against 1.d4',
}

export interface RepertoireLine {
  name: string
  eco: string
  pgn: string // "1. e4 e5 2. Nf3", as in the opening list
}

// Lines I chose or accepted, per slot. A slot that is absent has not been
// set up yet; an empty list means I cleared it.
export type Repertoire = Partial<Record<RepertoireSlot, RepertoireLine[]>>
