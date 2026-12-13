import type { MoveRecord } from '../data/types'

// How often a mistake or blunder of mine left a piece on each square to be
// taken by their best reply (the square comes from the board check that
// tagged the move).
export function lostSquares(moves: MoveRecord[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const m of moves) {
    if (m.label !== 'mistake' && m.label !== 'blunder') continue
    const square = m.facts?.lost?.square
    if (square) counts.set(square, (counts.get(square) ?? 0) + 1)
  }
  return counts
}

// Squares by count, most first; ties in board order.
export function topSquares(counts: Map<string, number>, n = 3): { square: string; count: number }[] {
  return [...counts.entries()]
    .map(([square, count]) => ({ square, count }))
    .sort((a, b) => b.count - a.count || a.square.localeCompare(b.square))
    .slice(0, n)
}
