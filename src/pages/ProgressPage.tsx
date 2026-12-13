import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { LineChart, type Point } from '../components/charts'
import { TimeFilterSwitch } from '../components/TimeFilterSwitch'
import { comparePeriods, weeklyProgress } from '../insights/progress'
import { useAnalysed } from '../insights/useAnalysed'
import { GROUP_TEXT, type WeaknessGroup } from '../insights/weaknesses'
import { loadTimeFilter, saveTimeFilter, type TimeFilter } from '../lib/timeFilter'

const RECENT_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000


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

// Before → recent, read like an instrument.
function CompareReadout({
  label,
  before,
  recent,
  change,
}: {
  label: string
  before: string
  recent: string
  change: ReturnType<typeof delta>
}) {
  const tone = !change || change.good === null ? '' : change.good ? 'delta-good' : 'delta-bad'
  return (
    <div className="card compare" role="group" aria-label={label}>
      <span className="eyebrow">{label}</span>
      <div className="readout">
        <div>
          <span className="eyebrow">Before</span>
          <span className="readout-value readout-before">{before}</span>
        </div>
        <svg width="42" height="16" viewBox="0 0 42 16" aria-hidden="true">
          <path d="M2 8h34M30 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        <div className="readout-after">
          <span className="eyebrow">Recent</span>
          <span className={`readout-value ${tone}`}>{recent}</span>
        </div>
      </div>
      {change && (
        <span className={`small ${tone || 'muted'}`}>
          {change.good === null ? change.text : `${change.up ? '▲' : '▼'} ${change.text}`}
          {change.good !== null && <span className="sr-only">{change.good ? ' (better)' : ' (worse)'}</span>}
        </span>
      )}
    </div>
  )
}

export function ProgressPage() {
  const { data, error } = useAnalysed()
  const [filter, setFilterState] = useState<TimeFilter>(loadTimeFilter)
  const setFilter = (f: TimeFilter) => {
    setFilterState(f)
    saveTimeFilter(f)
  }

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

  const counts = useMemo(() => {
    const c: Record<TimeFilter, number> = { all: 0, blitz: 0, rapid: 0, daily: 0 }
    for (const g of data?.games ?? []) {
      c.all++
      c[g.timeClass]++
    }
    return c
  }, [data])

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
      group: g,
      value: periods.recent.costByGroup.get(g) ?? 0,
      before: periods.earlier.games ? (periods.earlier.costByGroup.get(g) ?? 0) : null,
    }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value)
  const barMax = Math.max(0.0001, ...bars.map((b) => Math.max(b.value, b.before ?? 0)))
  const clocked = weeks.some((w) => w.lowClockShare !== null)
  const tipQuery = filter === 'all' ? '' : `?tc=${filter}`
  const fmtAcc = (v: number | null) => (v === null ? '–' : `${Math.round(v)}%`)
  const fmtBlunders = (v: number | null) => (v === null ? '–' : v.toFixed(1))

  return (
    <section className="progress-page wide stack-lg">
      <div className="page-head">
        <h1>Progress</h1>
        <p className="muted">How your play is changing, week by week.</p>
      </div>
      <TimeFilterSwitch value={filter} onChange={setFilter} counts={counts} />

      {games.length === 0 ? (
        <div className="card">
          <p>
            No analysed games here yet. Analyse games on the <Link to="/sync">Sync</Link> page.
          </p>
        </div>
      ) : (
        <>
          <div className="compare-row">
            <CompareReadout
              label="Accuracy"
              before={fmtAcc(periods.earlier.accuracy)}
              recent={fmtAcc(periods.recent.accuracy)}
              change={delta(periods.recent.accuracy, periods.earlier.accuracy, '%', 'up', 1)}
            />
            <CompareReadout
              label="Blunders a game"
              before={fmtBlunders(periods.earlier.blundersPerGame)}
              recent={fmtBlunders(periods.recent.blundersPerGame)}
              change={delta(periods.recent.blundersPerGame, periods.earlier.blundersPerGame, '', 'down', 0.1)}
            />
            <div className="card compare">
              <span className="eyebrow">What counts as recent</span>
              <span className="readout-value">{periods.recent.games}</span>
              <p className="small muted">
                {periods.recent.games === 1 ? 'game' : 'games'} in the last {RECENT_DAYS} days you played ({dayLabel(since)} to{' '}
                {dayLabel(newest)}), compared with the {periods.earlier.games} {periods.earlier.games === 1 ? 'game' : 'games'}{' '}
                before. {games.length} analysed in all.
              </p>
            </div>
          </div>

          <div className="progress-charts">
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
            <div className={`card stack ${clocked ? '' : 'span-all'}`}>
              <div className="panel-head">
                <h2>What cost you most, recent games</h2>
                {periods.earlier.games > 0 && (
                  <span className="eyebrow">
                    <span className="before-key" aria-hidden="true" /> before
                  </span>
                )}
              </div>
              {bars.length === 0 ? (
                <p className="muted small">No mistakes or blunders in the recent games.</p>
              ) : (
                <ol className="cost-bars">
                  {bars.map((b, i) => (
                    <li key={b.group}>
                      <Link to={`/tips/${GROUP_TEXT[b.group].tipId}${tipQuery}`}>{GROUP_TEXT[b.group].title}</Link>
                      <span className="cost-track">
                        <span className={`cost-fill ${i === 0 ? 'top' : ''}`} style={{ width: `${(b.value / barMax) * 100}%` }} />
                        {b.before !== null && (
                          <span className="cost-before" style={{ left: `${(b.before / barMax) * 100}%` }} aria-hidden="true" />
                        )}
                      </span>
                      <span className="cost-value">{b.value.toFixed(1)}</span>
                      {b.before !== null && <span className="cost-detail">before: {b.before.toFixed(1)} a game</span>}
                    </li>
                  ))}
                </ol>
              )}
              <p className="muted small">
                Winning chances lost (in win% points) per game through mistakes and blunders of each kind.
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
