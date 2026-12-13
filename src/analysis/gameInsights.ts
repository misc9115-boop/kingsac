import { Chess } from 'chess.js'
import type { ParsedMove } from '../chess/pgn'
import type { Color, EngineScore, GameInsights, MoveRecord, PrincipleFlag } from '../data/types'
import { matchOpening, type Book } from '../openings/book'
import { boardFromFen } from './phase'

const MATE_CP = 10000
const SKIP_PLIES = 10 // ignore the first moves when looking for best/worst scores

// My score in centipawns from White's-side score.
export function myCp(score: EngineScore, myColor: Color): number {
  const white = score.mate !== null ? (score.mate > 0 ? MATE_CP : -MATE_CP) : Math.max(-MATE_CP, Math.min(MATE_CP, score.cp ?? 0))
  return myColor === 'white' ? white : -white
}

const HOME: Record<Color, string[]> = {
  white: ['b1', 'g1', 'c1', 'f1'],
  black: ['b8', 'g8', 'c8', 'f8'],
}
const MINOR_AT_HOME: Record<string, string> = { b1: 'n', g1: 'n', c1: 'b', f1: 'b', b8: 'n', g8: 'n', c8: 'b', f8: 'b' }

// Knights and bishops of mine still on their starting squares.
export function minorsAtHome(fen: string, myColor: Color): number {
  const board = boardFromFen(fen)
  const mine = myColor === 'white' ? 'w' : 'b'
  return HOME[myColor].filter((sq) => {
    const p = board.squares[Number(sq[1]) - 1][sq.charCodeAt(0) - 97]
    return p?.color === mine && p.type === MINOR_AT_HOME[sq]
  }).length
}

// Beginner opening principles, from my first moves.
export function principleFlags(moves: ParsedMove[], myColor: Color): PrincipleFlag[] {
  const mine = moves.filter((m) => m.color === myColor)
  const flags: PrincipleFlag[] = []
  if (mine.slice(0, 4).some((m) => m.san.startsWith('Q'))) flags.push('early_queen')

  // A piece moved twice: a quiet move starting where my earlier quiet move ended.
  const quiet = (m: ParsedMove) => !m.san.includes('x') && !m.san.includes('+') && !m.san.includes('#')
  const firstEight = mine.slice(0, 8)
  const twice = firstEight.some((m, i) => {
    if (!quiet(m) || /^[a-h]/.test(m.san) || m.san.startsWith('O')) return false
    const from = m.uci.slice(0, 2)
    return firstEight.slice(0, i).some((earlier) => quiet(earlier) && earlier.uci.slice(2, 4) === from)
  })
  if (twice) flags.push('same_piece_twice')

  if (mine.length >= 10) {
    if (!mine.slice(0, 10).some((m) => m.san.startsWith('O-O'))) flags.push('no_castle')
    if (minorsAtHome(mine[9].fenAfter, myColor) >= 2) flags.push('undeveloped')
  }

  const grab = mine.slice(0, 10).some((m) => {
    if (!m.san.startsWith('Qx')) return false
    const target = boardFromFen(m.fenBefore).squares[Number(m.uci[3]) - 1][m.uci.charCodeAt(2) - 97]
    return target?.type === 'p' && minorsAtHome(m.fenBefore, myColor) >= 2
  })
  if (grab) flags.push('pawn_grab')
  return flags
}

function onlyKingsAndPawns(fen: string): boolean {
  return !/[nbrqNBRQ]/.test(fen.split(' ')[0])
}

export function computeInsights({
  moves,
  fens,
  whiteEvals,
  myColor,
  myMoves,
  endgameAt,
  timeControl,
  book,
}: {
  moves: ParsedMove[]
  fens: string[]
  whiteEvals: EngineScore[]
  myColor: Color
  myMoves: MoveRecord[]
  endgameAt: number | null
  timeControl: { baseMs: number; incMs: number } | null
  book: Book | null
}): GameInsights {
  const scores = whiteEvals.map((e) => myCp(e, myColor)).slice(SKIP_PLIES)
  const myClocks = moves.filter((m) => m.color === myColor && m.clockMs !== null).map((m) => m.clockMs as number)

  // A capture of mine in the endgame leading straight into a king-and-pawn
  // ending in which I am then losing (below 25% after, at least 40% before).
  const badPawnEndingTrades = myMoves
    .filter((m) => m.phase === 'endgame' && m.san.includes('x') && m.winBefore >= 40 && m.winAfter < 25)
    .filter((m) => {
      const chess = new Chess(m.fenBefore)
      try {
        chess.move(m.san)
      } catch {
        return false
      }
      return onlyKingsAndPawns(chess.fen())
    })
    .map((m) => m.ply)

  return {
    opening: book ? matchOpening(book, fens, myColor) : null,
    principles: principleFlags(moves, myColor),
    bestCp: scores.length > 0 ? Math.max(...scores) : null,
    worstCp: scores.length > 0 ? Math.min(...scores) : null,
    endgameAt,
    endgameCp: endgameAt !== null && whiteEvals[endgameAt] ? myCp(whiteEvals[endgameAt], myColor) : null,
    badPawnEndingTrades,
    baseMs: timeControl?.baseMs ?? null,
    lowestClockMs: timeControl && myClocks.length > 0 ? Math.min(...myClocks) : null,
  }
}
