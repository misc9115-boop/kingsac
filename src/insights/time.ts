import type { GameRecord, MoveRecord } from '../data/types'

// A move played in under 2 seconds counts as rushed; a move made with less
// than 10% of the starting clock left counts as in time trouble.
export const RUSHED_MS = 2000
export const LOW_CLOCK_SHARE = 0.1

export interface Bucket {
  moves: number
  errors: number // mistakes and blunders
  rate: number | null // errors per move
}

export interface TimeStats {
  games: number // Blitz and Rapid games analysed
  rushed: Bucket
  lowClock: Bucket
  normal: Bucket
  timeoutLosses: number
  lossesTotal: number
  gamesBelowLowClock: number // games where my clock fell below 10%
  avgOpeningMoveMs: number | null
  avgLaterMoveMs: number | null
}

function bucket(list: MoveRecord[]): Bucket {
  const errors = list.filter((m) => m.label === 'mistake' || m.label === 'blunder').length
  return { moves: list.length, errors, rate: list.length > 0 ? errors / list.length : null }
}

const mean = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export function timeStats(games: GameRecord[], moves: MoveRecord[]): TimeStats {
  const live = games.filter((g) => g.timeClass !== 'daily' && g.insights?.baseMs)
  const baseByUrl = new Map(live.map((g) => [g.url, g.insights!.baseMs as number]))
  const timed = moves.filter((m) => baseByUrl.has(m.gameUrl) && m.timeSpentMs !== null && m.clockLeftMs !== null)
  const isLow = (m: MoveRecord) => (m.clockLeftMs as number) < LOW_CLOCK_SHARE * (baseByUrl.get(m.gameUrl) as number)
  const isRushed = (m: MoveRecord) => (m.timeSpentMs as number) < RUSHED_MS
  const losses = live.filter((g) => g.result === 'loss')

  return {
    games: live.length,
    rushed: bucket(timed.filter((m) => isRushed(m) && !isLow(m))),
    lowClock: bucket(timed.filter(isLow)),
    normal: bucket(timed.filter((m) => !isRushed(m) && !isLow(m))),
    // chess.com's code for the loser's side when the flag falls.
    timeoutLosses: losses.filter((g) => g.termination === 'timeout').length,
    lossesTotal: losses.length,
    gamesBelowLowClock: live.filter(
      (g) => g.insights?.lowestClockMs != null && g.insights.lowestClockMs < LOW_CLOCK_SHARE * (g.insights.baseMs as number),
    ).length,
    avgOpeningMoveMs: mean(timed.filter((m) => m.phase === 'opening').map((m) => m.timeSpentMs as number)),
    avgLaterMoveMs: mean(timed.filter((m) => m.phase !== 'opening').map((m) => m.timeSpentMs as number)),
  }
}
