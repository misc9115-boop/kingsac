import type { EngineScore as Score, MoveLabel } from '../data/types'

// Win% as Lichess computes it (scalachess WinPercent, checked December 2026):
// centipawns are capped at ±1000, a forced mate counts as ±1000, and
// win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1).
const MULTIPLIER = -0.00368208
const CEILING = 1000

export function winPercentFromCp(cp: number): number {
  const capped = Math.max(-CEILING, Math.min(CEILING, cp))
  const chances = 2 / (1 + Math.exp(MULTIPLIER * capped)) - 1
  return 50 + 50 * chances
}

// Win% for the side the score is relative to.
export function winPercent(score: Score): number {
  if (score.mate !== null) {
    // mate 0 means that side is checkmated.
    return winPercentFromCp(score.mate > 0 ? CEILING : -CEILING)
  }
  return winPercentFromCp(score.cp ?? 0)
}

export function negate(score: Score): Score {
  return {
    cp: score.cp === null ? null : -score.cp,
    mate: score.mate === null ? null : -score.mate,
  }
}

// Lichess labels a move by how much it lowers the mover's winning chances
// (scale -1..1): 0.1 inaccuracy, 0.2 mistake, 0.3 blunder (lila Advice.scala).
// On the 0-100 win% scale that is a drop of 5, 10 and 15 points.
export const LABEL_THRESHOLDS = { inaccuracy: 5, mistake: 10, blunder: 15 } as const

export function labelMove(cost: number, playedBest: boolean): MoveLabel {
  if (playedBest) return 'best'
  if (cost >= LABEL_THRESHOLDS.blunder) return 'blunder'
  if (cost >= LABEL_THRESHOLDS.mistake) return 'mistake'
  if (cost >= LABEL_THRESHOLDS.inaccuracy) return 'inaccuracy'
  return 'good'
}

// Lichess's per-move accuracy from the mover's win% before and after
// (lila AccuracyPercent.scala).
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100
  const diff = winBefore - winAfter
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * diff) - 3.166924740191411 + 1
  return Math.max(0, Math.min(100, raw))
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function standardDeviation(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  return Math.sqrt(values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / values.length)
}

// One player's accuracy for a whole game, as Lichess computes it (lila
// AccuracyPercent.gameAccuracy): the average of (a) move accuracies weighted
// by how much the position was swinging around that move and (b) their
// harmonic mean. `whiteWin` holds White's win% for every position, start
// first; `whiteMovesFirst` is false only for games set up with Black to move.
export function gameAccuracy(
  whiteWin: number[],
  color: 'white' | 'black',
  whiteMovesFirst = true,
): number | null {
  if (whiteWin.length < 2) return null
  const windowSize = clamp(Math.floor((whiteWin.length - 1) / 10), 2, 8)
  const windows: number[][] = []
  const head = whiteWin.slice(0, windowSize)
  for (let i = 0; i < Math.min(windowSize, whiteWin.length) - 2; i++) windows.push(head)
  if (whiteWin.length <= windowSize) windows.push(whiteWin)
  else for (let i = 0; i + windowSize <= whiteWin.length; i++) windows.push(whiteWin.slice(i, i + windowSize))
  const weights = windows.map((w) => clamp(standardDeviation(w), 0.5, 12))

  const mine: { accuracy: number; weight: number }[] = []
  for (let i = 0; i + 1 < whiteWin.length && i < weights.length; i++) {
    const mover = (i % 2 === 0) === whiteMovesFirst ? 'white' : 'black'
    if (mover !== color) continue
    const [prev, next] = [whiteWin[i], whiteWin[i + 1]]
    const accuracy = color === 'white' ? moveAccuracy(prev, next) : moveAccuracy(next, prev)
    mine.push({ accuracy, weight: weights[i] })
  }
  if (mine.length === 0) return null
  const totalWeight = mine.reduce((s, m) => s + m.weight, 0)
  const weighted = mine.reduce((s, m) => s + m.accuracy * m.weight, 0) / totalWeight
  const harmonic = mine.length / mine.reduce((s, m) => s + 1 / Math.max(1, m.accuracy), 0)
  return (weighted + harmonic) / 2
}
