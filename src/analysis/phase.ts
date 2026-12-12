// Splits a game into opening, middlegame and endgame.
// Ported from scalachess Divider.scala (MIT, (c) Thibault Duplessis), which
// Lichess uses: the middlegame starts at the first position with at most 10
// major and minor pieces, a sparse back rank, or high "mixedness"; the
// endgame starts at the first position (after that) with at most 6.

import type { Phase } from '../data/types'

interface Board {
  // board[rank][file], rank 0 = rank 1, file 0 = a-file; 'w' or 'b' piece
  // colour plus lowercase piece letter, or null.
  squares: ({ color: 'w' | 'b'; type: string } | null)[][]
}

export function boardFromFen(fen: string): Board {
  const rows = fen.split(' ')[0].split('/')
  const squares: Board['squares'] = Array.from({ length: 8 }, () => Array(8).fill(null))
  rows.forEach((row, i) => {
    const rank = 7 - i
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch)
      } else {
        squares[rank][file] = { color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() }
        file++
      }
    }
  })
  return { squares }
}

function majorsAndMinors(board: Board): number {
  let n = 0
  for (const rank of board.squares) for (const sq of rank) if (sq && sq.type !== 'k' && sq.type !== 'p') n++
  return n
}

function backrankSparse(board: Board): boolean {
  const white = board.squares[0].filter((sq) => sq?.color === 'w').length
  const black = board.squares[7].filter((sq) => sq?.color === 'b').length
  return white < 4 || black < 4
}

function score(y: number, white: number, black: number): number {
  switch (white) {
    case 0:
      switch (black) {
        case 1: return 1 + y
        case 2: return y < 6 ? 2 + (6 - y) : 0
        case 3: return y < 7 ? 3 + (7 - y) : 0
        case 4: return y < 7 ? 3 + (7 - y) : 0
        default: return 0
      }
    case 1:
      switch (black) {
        case 0: return 1 + (8 - y)
        case 1: return 5 + Math.abs(4 - y)
        case 2: return 4 + (7 - y)
        case 3: return 5 + (7 - y)
        default: return 0
      }
    case 2:
      switch (black) {
        case 0: return y > 2 ? 2 + (y - 2) : 0
        case 1: return 4 + (y - 1)
        case 2: return 7
        default: return 0
      }
    case 3:
      switch (black) {
        case 0: return y > 1 ? 3 + (y - 1) : 0
        case 1: return 5 + (y - 1)
        default: return 0
      }
    case 4:
      return black === 0 && y > 1 ? 3 + (y - 1) : 0
    default:
      return 0
  }
}

// Sum over every 2x2 block of squares (49 of them).
function mixedness(board: Board): number {
  let acc = 0
  for (let rank = 0; rank < 7; rank++) {
    for (let file = 0; file < 7; file++) {
      let white = 0
      let black = 0
      for (const [dr, df] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        const sq = board.squares[rank + dr][file + df]
        if (sq?.color === 'w') white++
        else if (sq?.color === 'b') black++
      }
      acc += score(rank + 1, white, black)
    }
  }
  return acc
}

export interface Division {
  middle: number | null // index of the first middlegame position
  end: number | null // index of the first endgame position
}

// fens[i] is the position after i half-moves (fens[0] = start).
export function divide(fens: string[]): Division {
  const boards = fens.map(boardFromFen)
  const mid = boards.findIndex(
    (b) => majorsAndMinors(b) <= 10 || backrankSparse(b) || mixedness(b) > 150,
  )
  if (mid === -1) return { middle: null, end: null }
  const end = boards.findIndex((b) => majorsAndMinors(b) <= 6)
  return {
    middle: end === -1 || mid < end ? mid : null,
    end: end === -1 ? null : end,
  }
}

// Phase of the position at index i.
export function phaseAt(division: Division, i: number): Phase {
  if (division.end !== null && i >= division.end) return 'endgame'
  if (division.middle !== null && i >= division.middle) return 'middlegame'
  return 'opening'
}
