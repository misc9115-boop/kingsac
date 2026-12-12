import { Chess } from 'chess.js'
import type { Color } from '../data/types'

export interface ParsedMove {
  ply: number // 1 = White's first move
  color: Color
  san: string
  uci: string // e.g. "e2e4", "e7e8q"
  fenBefore: string
  fenAfter: string
  clockMs: number | null // time left on the mover's clock after the move
}

export interface ParsedGame {
  headers: Record<string, string>
  moves: ParsedMove[]
}

// chess.com writes one {[%clk H:MM:SS(.s)]} comment after every move. Daily
// games can show more than 24 hours, so the hour part may have several digits.
const CLOCK_PATTERN = /\[%clk\s+(\d+):(\d{2}):(\d{2}(?:\.\d+)?)\]/g

export function parseClock(hours: string, minutes: string, seconds: string): number {
  return Math.round(
    (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000,
  )
}

export function extractClocks(pgn: string): number[] {
  return [...pgn.matchAll(CLOCK_PATTERN)].map((m) => parseClock(m[1], m[2], m[3]))
}

// Parses a chess.com PGN. chess.js validates the moves; clocks are read with
// our own pattern because chess.js keeps comments but does not parse them.
export function parseGamePgn(pgn: string): ParsedGame {
  const chess = new Chess()
  chess.loadPgn(pgn)
  const history = chess.history({ verbose: true })
  const clocks = extractClocks(pgn)
  // Only trust clocks when there is exactly one per move.
  const clocksFit = clocks.length === history.length

  const moves = history.map((move, index) => ({
    ply: index + 1,
    color: (move.color === 'w' ? 'white' : 'black') as Color,
    san: move.san,
    uci: move.lan,
    fenBefore: move.before,
    fenAfter: move.after,
    clockMs: clocksFit ? clocks[index] : null,
  }))

  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(chess.getHeaders())) {
    if (typeof value === 'string') headers[key] = value
  }
  return { headers, moves }
}
