import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { BarList, LineChart, StatTile, type Point } from '../components/charts'
import type { TimeClass } from '../data/types'
import { comparePeriods, weeklyProgress, type PeriodSummary } from '../insights/progress'
import { useAnalysed } from '../insights/useAnalysed'
import { GROUP_TEXT, type WeaknessGroup } from '../insights/weaknesses'

const RECENT_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

const FILTERS: { value: TimeClass | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'daily', label: 'Daily' },
]

const weekLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const dayLabel = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

function delta(recent: number | null, earlier: number | null, unit: string, goodWhen: 'up' | 'down', minimum: number) {
  if (recent === null || earlier === null) return undefined
  const change = recent - earlier
  const text = `${Math.abs(change).toFixed(unit === '%' ? 0 : 1)}${unit} vs before`
  if (Math.abs(change) < minimum) return { text: `about the same as before`, up: change >= 0, good: null }
  return { text, up: change > 0, good: change > 0 === (goodWhen === 'up') }
}

function costText(p: PeriodSummary, group: WeaknessGroup) {
  return (p.costByGroup.get(group) ?? 0).toFixed(1)
}

export function ProgressPage() {
  const { data, error } = useAnalysed()
  const [filter, setFilter] = useState<TimeClass | 'all'>('all')

  const view = useMemo(() => {
    if (!data) return null
    const games = filter === 'all' ? data.games : data.games.filter((g) => g.timeClass === filter)
    const urls = new Set(games.map((g) => g.url))
    const moves = data.moves.filter((m) => urls.has(m.gameUrl))
    const weeks = weeklyProgress(games, moves)
    const newest = games.reduce((t, g) => Math.max(t, Date.parse(g.endTime)), 0)
    const since = new Date(newest - RECENT_DAYS * DAY_MS)
    return { games, weeks, since, newest: new Date(newest), periods: comparePeriods(games, moves, since) }
  }, [data, filter])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!data || !view) return <p className="status">Loading…</p>

  const { games, weeks, periods, since, newest } = view
  const point = (value: number | null, games: number, w: string): Point => ({
    label: weekLabel(w),
    value,
    note: `${games} ${games === 1 ? 'game' : 'games'}`,
  })
  const groups = Object.keys(GROUP_TEXT) as WeaknessGroup[]
  const bars = groups
    .map((g) => ({
      label: GROUP_TEXT[g].title,
      value: periods.recent.costByGroup.get(g) ?? 0,
      detail: periods.earlier.games ? `before: ${costText(periods.earlier, g)} a game` : undefined,
    }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value)
  const clocked = weeks.some((w) => w.lowClockShare !== null)

  return (
    <section className="stack">
      <h1>Progress</h1>
      <div className="segmented" role="group" aria-label="Time control">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>

      {games.length === 0 ? (
        <div className="card">
          <p>
            No analysed games here yet. Analyse games on the <Link to="/sync">Sync</Link> page.
          </p>
        </div>
      ) : (
        <>
          <p className="muted small">
            {games.length} analysed games. "Recent" is the last {RECENT_DAYS} days you played ({dayLabel(since)} to{' '}
            {dayLabel(newest)}: {periods.recent.games} games), compared with the {periods.earlier.games} games before.
          </p>
          <div className="stat-row">
            <StatTile
              label="Accuracy, recent"
              value={periods.recent.accuracy === null ? '–' : `${Math.round(periods.recent.accuracy)}%`}
              delta={delta(periods.recent.accuracy, periods.earlier.accuracy, '%', 'up', 1)}
            />
            <StatTile
              label="Blunders a game, recent"
              value={periods.recent.blundersPerGame === null ? '–' : periods.recent.blundersPerGame.toFixed(1)}
              delta={delta(periods.recent.blundersPerGame, periods.earlier.blundersPerGame, '', 'down', 0.1)}
            />
          </div>

          <div className="card stack">
            <LineChart
              title="Accuracy by week"
              points={weeks.map((w) => point(w.accuracy, w.games, w.weekStart))}
              format={(v) => `${Math.round(v)}%`}
              yMax={100}
              goodDirection="up"
            />
          </div>
          <div className="card stack">
            <LineChart
              title="Blunders a game, by week"
              points={weeks.map((w) => point(w.blundersPerGame, w.games, w.weekStart))}
              format={(v) => v.toFixed(1)}
              goodDirection="down"
            />
          </div>
          {clocked && (
            <div className="card stack">
              <LineChart
                title="Games in time trouble, by week"
                points={weeks.map((w) => point(w.lowClockShare === null ? null : w.lowClockShare * 100, w.games, w.weekStart))}
                format={(v) => `${Math.round(v)}%`}
                yMax={100}
                goodDirection="down"
              />
              <p className="muted small">Share of Blitz and Rapid games where your clock fell below 10% of the starting time.</p>
            </div>
          )}
          <div className="card stack">
            <BarList
              title="What cost you most, recent games"
              bars={bars}
              format={(v) => `${v.toFixed(1)} a game`}
            />
            <p className="muted small">
              Winning chances lost (in win% points) per game through mistakes and blunders of each kind.
            </p>
          </div>
        </>
      )}
    </section>
  )
}
