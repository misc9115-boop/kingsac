import { LOW_CLOCK_SHARE } from './time'
import type { GameRecord, MoveRecord } from '../data/types'
import { GROUP_OF, type WeaknessGroup } from './weaknesses'
import { primaryTag } from '../analysis/explain'

// Weekly figures over my analysed games. Weeks start on Monday (UTC, as
// chess.com end times are), and only weeks with games are listed.
export interface WeekPoint {
  weekStart: string // YYYY-MM-DD, a Monday
  games: number
  accuracy: number | null // mean of the games' accuracy
  blundersPerGame: number
  mistakesPerGame: number // mistakes and blunders
  lowClockShare: number | null // share of clocked games where my clock fell below 10%
  scoreShare: number // points per game: win 1, draw 0.5
}

export function weekStart(iso: string): string {
  const d = new Date(iso)
  const day = (d.getUTCDay() + 6) % 7 // Monday = 0
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day))
  return monday.toISOString().slice(0, 10)
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

function lowClock(g: GameRecord): boolean | null {
  const i = g.insights
  if (!i || i.baseMs === null || i.lowestClockMs === null) return null
  return i.lowestClockMs < i.baseMs * LOW_CLOCK_SHARE
}

export function weeklyProgress(games: GameRecord[], moves: MoveRecord[]): WeekPoint[] {
  const counts = new Map<string, { mistakes: number; blunders: number }>()
  for (const m of moves) {
    if (m.label !== 'mistake' && m.label !== 'blunder') continue
    const c = counts.get(m.gameUrl) ?? { mistakes: 0, blunders: 0 }
    c.mistakes++
    if (m.label === 'blunder') c.blunders++
    counts.set(m.gameUrl, c)
  }
  const weeks = new Map<string, GameRecord[]>()
  for (const g of games) {
    const w = weekStart(g.endTime)
    weeks.set(w, [...(weeks.get(w) ?? []), g])
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([w, gs]) => {
      const clocked = gs.map(lowClock).filter((x): x is boolean => x !== null)
      return {
        weekStart: w,
        games: gs.length,
        accuracy: mean(gs.map((g) => g.accuracy).filter((a): a is number => a != null)),
        blundersPerGame: gs.reduce((s, g) => s + (counts.get(g.url)?.blunders ?? 0), 0) / gs.length,
        mistakesPerGame: gs.reduce((s, g) => s + (counts.get(g.url)?.mistakes ?? 0), 0) / gs.length,
        lowClockShare: clocked.length ? clocked.filter(Boolean).length / clocked.length : null,
        scoreShare: gs.reduce((s, g) => s + (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0), 0) / gs.length,
      }
    })
}

export interface PeriodSummary {
  games: number
  accuracy: number | null
  blundersPerGame: number | null
  costByGroup: Map<WeaknessGroup, number> // win% points lost per game
}

// Splits games at a date: the recent period and everything before it.
export function comparePeriods(
  games: GameRecord[],
  moves: MoveRecord[],
  since: Date,
): { recent: PeriodSummary; earlier: PeriodSummary } {
  const summarise = (gs: GameRecord[]): PeriodSummary => {
    const urls = new Set(gs.map((g) => g.url))
    const mine = moves.filter((m) => urls.has(m.gameUrl) && (m.label === 'mistake' || m.label === 'blunder'))
    const cost = new Map<WeaknessGroup, number>()
    for (const m of mine) {
      const g = GROUP_OF[primaryTag(m.tags)]
      cost.set(g, (cost.get(g) ?? 0) + m.cost / gs.length)
    }
    return {
      games: gs.length,
      accuracy: mean(gs.map((g) => g.accuracy).filter((a): a is number => a != null)),
      blundersPerGame: gs.length ? mine.filter((m) => m.label === 'blunder').length / gs.length : null,
      costByGroup: cost,
    }
  }
  const t = since.getTime()
  return {
    recent: summarise(games.filter((g) => Date.parse(g.endTime) >= t)),
    earlier: summarise(games.filter((g) => Date.parse(g.endTime) < t)),
  }
}
