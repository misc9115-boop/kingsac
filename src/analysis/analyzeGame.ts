import { Chess } from 'chess.js'
import { parseGamePgn, type ParsedMove } from '../chess/pgn'
import {
  ANALYSIS_VERSION,
  CHECKMATE_CP,
  type EngineScore,
  type GameAnalysis,
  type GameRecord,
  type MoveRecord,
} from '../data/types'
import type { Evaluation } from '../engine/uci'
import type { Book } from '../openings/book'
import { computeInsights } from './gameInsights'
import { divide, phaseAt } from './phase'
import { tagMistake } from './tactics'
import { gameAccuracy, labelMove, negate, winPercent } from './winPercent'

// What the analysis needs from an engine (UciEngine fits).
export interface PositionEvaluator {
  name: string | null
  evaluate(fen: string, depth: number): Promise<Evaluation>
  newGame(): Promise<void>
}

const BEST_LINE_LENGTH = 6

function sideToMoveIsWhite(fen: string): boolean {
  return fen.split(' ')[1] === 'w'
}

// The engine's score is from the side to move; this turns it into White's.
export function whiteScore(evaluation: Evaluation, fen: string): EngineScore {
  const { score } = evaluation
  const own: EngineScore =
    score.mate === 0 ? { cp: -CHECKMATE_CP, mate: null } : { cp: score.cp, mate: score.mate }
  return sideToMoveIsWhite(fen) ? own : negate(own)
}

// Turns a line of UCI moves into SAN, stopping at the first illegal one.
export function uciLineToSan(fen: string, line: string[], max = BEST_LINE_LENGTH): string[] {
  const chess = new Chess(fen)
  const san: string[] = []
  for (const uci of line.slice(0, max)) {
    try {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      san.push(move.san)
    } catch {
      break
    }
  }
  return san
}

// "180" -> 3 min, no increment; "180+2" -> 2 s increment; daily -> null.
export function parseTimeControl(tc: string | undefined): { baseMs: number; incMs: number } | null {
  const m = tc?.match(/^(\d+)(?:\+(\d+))?$/)
  if (!m) return null
  return { baseMs: Number(m[1]) * 1000, incMs: Number(m[2] ?? 0) * 1000 }
}

// Time each move took, from the clock left after each move:
// spent = previous clock - this clock + increment. Whether chess.com's clock
// comment already includes the increment is not verified; either way this
// gives the same answer for every move except each side's first, which may
// be overstated by one increment.
export function timeSpent(moves: ParsedMove[], tc: string | undefined): (number | null)[] {
  const control = parseTimeControl(tc)
  if (!control) return moves.map(() => null)
  const last: Record<string, number> = { white: control.baseMs, black: control.baseMs }
  return moves.map((m) => {
    if (m.clockMs === null) return null
    const spent = last[m.color] - m.clockMs + control.incMs
    last[m.color] = m.clockMs
    return Math.max(0, spent)
  })
}

function lineOf(evaluation: Evaluation): string[] {
  if (evaluation.pv.length > 0) return evaluation.pv
  return evaluation.bestMove ? [evaluation.bestMove] : []
}

export interface AnalyzeOptions {
  depth: number
  // Called after each position is searched.
  onPosition?: (done: number, total: number) => void
  signal?: AbortSignal
  // Named openings, to name the game's opening. Without it, no opening.
  book?: Book | null
}

export interface AnalyzedGame {
  analysis: GameAnalysis
  moves: MoveRecord[] // only the moves I played
}

export async function analyzeGame(
  game: GameRecord,
  engine: PositionEvaluator,
  { depth, onPosition, signal, book = null }: AnalyzeOptions,
): Promise<AnalyzedGame> {
  const parsed = parseGamePgn(game.pgn)
  const moves = parsed.moves
  const fens = moves.length > 0 ? [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)] : []

  await engine.newGame()
  const evaluations: Evaluation[] = []
  for (const fen of fens) {
    signal?.throwIfAborted()
    evaluations.push(await engine.evaluate(fen, depth))
    onPosition?.(evaluations.length, fens.length)
  }
  const whiteEvals = evaluations.map((e, i) => whiteScore(e, fens[i]))

  const division = divide(fens)
  const spent = timeSpent(moves, parsed.headers.TimeControl)
  const mine = game.myColor
  const fromMySide = (s: EngineScore) => (mine === 'white' ? s : negate(s))

  const records: MoveRecord[] = []
  moves.forEach((move, i) => {
    if (move.color !== mine) return
    const before = evaluations[i]
    const evalBefore = fromMySide(whiteEvals[i])
    const evalAfter = fromMySide(whiteEvals[i + 1])
    const winBefore = winPercent(evalBefore)
    const winAfter = winPercent(evalAfter)
    const cost = Math.max(0, winBefore - winAfter)
    const after = evaluations[i + 1]
    const record: MoveRecord = {
      gameUrl: game.url,
      ply: move.ply,
      san: move.san,
      uci: move.uci,
      fenBefore: move.fenBefore,
      evalBefore,
      evalAfter,
      bestMove: before.bestMove,
      bestLine: uciLineToSan(move.fenBefore, lineOf(before)),
      replyLine: uciLineToSan(move.fenAfter, lineOf(after)),
      winBefore,
      winAfter,
      cost,
      label: labelMove(cost, before.bestMove === move.uci),
      phase: phaseAt(division, i),
      clockLeftMs: move.clockMs,
      timeSpentMs: spent[i],
    }
    if (record.label !== 'best' && record.label !== 'good') {
      Object.assign(record, tagMistake(record))
    }
    records.push(record)
  })

  const accuracy =
    fens.length > 0
      ? gameAccuracy(whiteEvals.map(winPercent), mine, sideToMoveIsWhite(fens[0]))
      : null

  const insights = computeInsights({
    moves,
    fens,
    whiteEvals,
    myColor: mine,
    myMoves: records,
    endgameAt: division.end,
    timeControl: parseTimeControl(parsed.headers.TimeControl),
    book,
  })

  return {
    analysis: {
      version: ANALYSIS_VERSION,
      gameUrl: game.url,
      engine: engine.name ?? 'Stockfish',
      depth,
      analyzedAt: new Date().toISOString(),
      evals: whiteEvals,
      accuracy,
      insights,
    },
    moves: records,
  }
}
