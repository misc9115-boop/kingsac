import { Chess } from 'chess.js'
import { LABEL_THRESHOLDS } from '../analysis/winPercent'
import type { MoveRecord } from '../data/types'
import { newItem } from './schedule'
import type { PracticeItem, Puzzle } from './types'

// SAN moves to UCI from a position, stopping at the first illegal one.
export function sanLineToUci(fen: string, line: string[]): string[] {
  const chess = new Chess(fen)
  const out: string[] = []
  for (const san of line) {
    try {
      const m = chess.move(san)
      out.push(m.from + m.to + (m.promotion ?? ''))
    } catch {
      break
    }
  }
  return out
}

export function mineKey(gameUrl: string, ply: number): string {
  return `mine:${gameUrl}#${ply}`
}

// A "find the better move" puzzle for each of my mistakes and blunders.
// moves should be newest game first; new puzzles keep that order.
export function puzzlesFromMoves(moves: MoveRecord[], now: Date): PracticeItem[] {
  const out: PracticeItem[] = []
  for (const m of moves) {
    if (m.label !== 'mistake' && m.label !== 'blunder') continue
    const solution = sanLineToUci(m.fenBefore, m.bestLine)
    if (solution.length === 0 || solution[0] === m.uci) continue
    const puzzle: Puzzle = {
      fen: m.fenBefore,
      lastMove: null,
      solution,
      themes: m.tags ?? [],
      rating: null,
      gameUrl: m.gameUrl,
      ply: m.ply,
      played: m.san,
      winBefore: m.winBefore,
      tags: m.tags,
    }
    // Spread creation times by a millisecond so the original order survives sorting.
    out.push(newItem({ key: mineKey(m.gameUrl, m.ply), kind: 'mine', puzzle }, new Date(now.getTime() + out.length)))
  }
  return out
}

// Adds puzzles for mistakes that have none yet, and refreshes the position
// and line of existing ones (re-analysis can change the best move) while
// keeping their progress.
export function mergePuzzles(existing: PracticeItem[], fresh: PracticeItem[]): PracticeItem[] {
  const byKey = new Map(existing.map((i) => [i.key, i]))
  const changed: PracticeItem[] = []
  for (const f of fresh) {
    const old = byKey.get(f.key)
    if (!old) changed.push(f)
    else if (JSON.stringify(old.puzzle) !== JSON.stringify(f.puzzle)) changed.push({ ...old, puzzle: f.puzzle })
  }
  return changed
}

export type MoveVerdict = 'correct' | 'wrong' | 'ask_engine'

// Judges my move at step (0, 2, 4, ... in puzzle.solution).
// Lichess puzzles: the solution move, or any move that mates.
// My positions: the engine's move; any other move is for the engine to judge.
export function judgeMove(puzzle: Puzzle, kind: 'mine' | 'lichess', step: number, uci: string): MoveVerdict {
  if (uci === puzzle.solution[step]) return 'correct'
  const chess = new Chess(fenAtStep(puzzle, step))
  try {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return 'wrong'
  }
  if (chess.isCheckmate()) return 'correct'
  return kind === 'mine' && step === 0 ? 'ask_engine' : 'wrong'
}

// Whether another move is about as good as the engine's: it keeps my win%
// within an inaccuracy (5 points) of the best move's.
export function goodEnough(winBefore: number, winAfterMyMove: number): boolean {
  return winBefore - winAfterMyMove < LABEL_THRESHOLDS.inaccuracy
}

export function fenAtStep(puzzle: Puzzle, step: number): string {
  const chess = new Chess(puzzle.fen)
  for (const uci of puzzle.solution.slice(0, step)) {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  }
  return chess.fen()
}

// My own positions need only the first move; Lichess puzzles the whole line.
export function movesToFind(puzzle: Puzzle, kind: 'mine' | 'lichess'): number {
  return kind === 'mine' ? 1 : Math.ceil(puzzle.solution.length / 2)
}
