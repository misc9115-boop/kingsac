import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { timeControlLabel } from '../chesscom/convert'
import { TimeFilterSwitch } from '../components/TimeFilterSwitch'
import { useStore } from '../data/context'
import { TIME_CLASSES, type GameRecord, type GameResult } from '../data/types'
import { timeFilterLabel, type TimeFilter } from '../lib/timeFilter'

const PAGE_SIZE = 50
const RESULT_LETTER = { win: 'W', draw: 'D', loss: 'L' } as const
const RESULT_WORD = { win: 'won', draw: 'drawn', loss: 'lost' } as const

// chess.com's code for how the game ended (the loser's, or both sides' for a draw).
const BY: Record<string, string> = {
  checkmated: 'by checkmate',
  resigned: 'by resignation',
  timeout: 'on time',
  abandoned: 'by abandonment',
  agreed: 'by agreement',
  repetition: 'by repetition',
  stalemate: 'by stalemate',
  insufficient: 'by insufficient material',
  '50move': 'by the 50-move rule',
  timevsinsufficient: 'on time vs insufficient material',
}

// How a loss happened, for the summary.
const LOSS_HOW: Record<string, string> = {
  checkmated: 'Checkmated',
  resigned: 'Resigned',
  timeout: 'On time',
  abandoned: 'Abandoned',
}

function endingText(game: GameRecord): string {
  const head = game.result === 'win' ? 'Won' : game.result === 'loss' ? 'Lost' : 'Draw'
  const by = BY[game.termination]
  return by ? `${head} ${by}` : head
}

const dayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

function tally(games: GameRecord[]): Record<GameResult, number> {
  const t = { win: 0, draw: 0, loss: 0 }
  for (const g of games) t[g.result]++
  return t
}

function GameRow({ game }: { game: GameRecord }) {
  const moves = Math.ceil(game.moveCount / 2)
  return (
    <li className={`log-row log-${game.result}`}>
      <span className={`result result-${game.result}`} aria-label={game.result}>
        {RESULT_LETTER[game.result]}
      </span>
      <div className="log-main">
        <Link className="game-title" to={`/review?game=${encodeURIComponent(game.url)}`}>
          vs {game.oppName}
          {game.oppRating !== null && <span className="muted"> ({game.oppRating})</span>}
        </Link>
        <div className="muted small log-opening">{game.openingName ?? game.eco ?? 'Unknown opening'}</div>
      </div>
      <div className="log-ending small">
        <div>{endingText(game)}</div>
        <div className="muted">
          {moves} {moves === 1 ? 'move' : 'moves'}
        </div>
      </div>
      <div className="log-accuracy">
        {game.analyzedAt && game.accuracy != null ? (
          <>
            <span className="log-acc-value">{Math.round(game.accuracy)}%</span>
            <span className="meter" aria-hidden="true">
              <span style={{ width: `${Math.max(2, Math.min(100, game.accuracy))}%` }} />
            </span>
          </>
        ) : (
          <span className="muted small">{game.analyzedAt ? 'Analysed' : 'Not analysed'}</span>
        )}
      </div>
      <div className="log-meta small">
        <div>
          {timeControlLabel(game.timeControl)} · {game.myColor === 'white' ? 'White' : 'Black'}
        </div>
        <div className="muted">
          {timeLabel(game.endTime)} ·{' '}
          <a href={game.url} target="_blank" rel="noreferrer" className="muted">
            chess.com
          </a>
        </div>
      </div>
    </li>
  )
}

// Record, accuracy, form and how the losses happened, over the games loaded.
function LogSummary({ games, filter }: { games: GameRecord[]; filter: TimeFilter }) {
  const t = tally(games)
  const analysed = games.filter((g) => g.accuracy != null)
  const accuracy = analysed.length ? analysed.reduce((s, g) => s + g.accuracy!, 0) / analysed.length : null
  const form = games.slice(0, 10)
  const losses = new Map<string, number>()
  for (const g of games) if (g.result === 'loss') losses.set(g.termination, (losses.get(g.termination) ?? 0) + 1)
  const lossList = [...losses.entries()].sort((a, b) => b[1] - a[1])
  const scope = filter === 'all' ? '' : ` ${timeFilterLabel(filter)}`
  return (
    <div className="log-summary">
      <div className="card log-record">
        <span className="eyebrow">
          Last {games.length}
          {scope} {games.length === 1 ? 'game' : 'games'}
        </span>
        <span className="log-big mono">
          {t.win}–{t.draw}–{t.loss}
        </span>
        <span className="record-bar" aria-hidden="true">
          {(['win', 'draw', 'loss'] as const).map((r) =>
            t[r] > 0 ? <span key={r} className={`bar-${r}`} style={{ flexGrow: t[r] }} /> : null,
          )}
        </span>
        <span className="muted small">
          {t.win} {RESULT_WORD.win} · {t.draw} {RESULT_WORD.draw} · {t.loss} {RESULT_WORD.loss}
        </span>
      </div>
      <div className="card log-stat">
        <span className="eyebrow">Average accuracy</span>
        <span className="log-big mono">{accuracy === null ? '–' : `${Math.round(accuracy)}%`}</span>
        <span className="muted small">
          {analysed.length} of {games.length} analysed
        </span>
      </div>
      <div className="card log-stat">
        <span className="eyebrow">Form, newest first</span>
        <span
          className="form-strip"
          role="img"
          aria-label={`Last ${form.length} results: ${form.map((g) => RESULT_WORD[g.result]).join(', ')}`}
        >
          {form.map((g) => (
            <span key={g.url} className={`form-${g.result}`} />
          ))}
        </span>
        <span className="muted small">Green won, grey drawn, rust lost</span>
      </div>
      <div className="card log-stat log-lost">
        <span className="eyebrow">How you lost</span>
        {lossList.length === 0 ? (
          <span className="muted small">No losses here.</span>
        ) : (
          <div className="loss-list small">
            {lossList.slice(0, 4).map(([code, n]) => (
              <div key={code}>
                <span>{LOSS_HOW[code] ?? code}</span>
                <span className="mono">{n}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function GamesPage() {
  const store = useStore()
  const [filter, setFilter] = useState<TimeFilter>('all')
  // The list is tagged with the filter it was loaded for, so switching filter
  // shows "Loading…" until the new list arrives.
  const [loaded, setLoaded] = useState<{ filter: TimeFilter; games: GameRecord[] } | null>(null)
  const games = loaded?.filter === filter ? loaded.games : null
  const [hasMore, setHasMore] = useState(false)
  const [counts, setCounts] = useState<Record<TimeFilter, number> | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all(TIME_CLASSES.map((tc) => store.countGames(tc)))
      .then(([blitz, rapid, daily]) => active && setCounts({ all: blitz + rapid + daily, blitz, rapid, daily }))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [store])

  useEffect(() => {
    let active = true
    store
      .listGames({ timeClass: filter === 'all' ? undefined : filter, limit: PAGE_SIZE })
      .then((page) => {
        if (!active) return
        setLoaded({ filter, games: page })
        setHasMore(page.length === PAGE_SIZE)
      })
      .catch((e: unknown) => active && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      active = false
    }
  }, [store, filter])

  async function loadMore() {
    if (!games) return
    const page = await store.listGames({
      timeClass: filter === 'all' ? undefined : filter,
      limit: PAGE_SIZE,
      offset: games.length,
    })
    setLoaded({ filter, games: [...games, ...page] })
    setHasMore(page.length === PAGE_SIZE)
  }

  const days = useMemo(() => {
    const out: { key: string; label: string; games: GameRecord[] }[] = []
    for (const g of games ?? []) {
      const key = dayKey(g.endTime)
      if (out.length && out[out.length - 1].key === key) out[out.length - 1].games.push(g)
      else out.push({ key, label: dayLabel(g.endTime), games: [g] })
    }
    return out
  }, [games])

  return (
    <section className="games-page wide stack-lg">
      <div className="page-head">
        <h1>Games</h1>
        <p className="muted">Your imported games, newest first. Open one to go through it move by move.</p>
      </div>
      {counts ? (
        <TimeFilterSwitch value={filter} onChange={setFilter} counts={counts} />
      ) : (
        <TimeFilterSwitch value={filter} onChange={setFilter} />
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {games === null && !error && <p className="status">Loading…</p>}
      {games?.length === 0 && (
        <div className="card">
          <p>
            No games yet. <Link to="/sync">Sync your games</Link> from chess.com.
          </p>
        </div>
      )}
      {games && games.length > 0 && (
        <>
          <LogSummary games={games} filter={filter} />
          <div className="game-log">
            {days.map((day) => {
              const t = tally(day.games)
              return (
                <section key={day.key} className="log-day" aria-label={day.label}>
                  <h2 className="log-day-head">
                    <span>{day.label}</span>
                    <span className="eyebrow">
                      {day.games.length} {day.games.length === 1 ? 'game' : 'games'} · {t.win} won · {t.draw} drawn · {t.loss} lost
                    </span>
                  </h2>
                  <ul className="log-rows">
                    {day.games.map((g) => (
                      <GameRow key={g.url} game={g} />
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
          {hasMore && (
            <button type="button" className="secondary" onClick={() => void loadMore()}>
              Show more
            </button>
          )}
        </>
      )}
    </section>
  )
}
