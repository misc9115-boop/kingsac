import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { timeControlLabel } from '../chesscom/convert'
import { useStore } from '../data/context'
import type { GameRecord, TimeClass } from '../data/types'

const PAGE_SIZE = 50
const FILTERS: { value: TimeClass | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'daily', label: 'Daily' },
]
const RESULT_LETTER = { win: 'W', draw: 'D', loss: 'L' } as const

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function GameRow({ game }: { game: GameRecord }) {
  return (
    <li className="game-row">
      <span className={`result result-${game.result}`} aria-label={game.result}>
        {RESULT_LETTER[game.result]}
      </span>
      <div className="game-main">
        <Link className="game-title" to={`/review?game=${encodeURIComponent(game.url)}`}>
          vs {game.oppName}
          {game.oppRating !== null && <span className="muted"> ({game.oppRating})</span>}
        </Link>
        <div className="muted small">{game.openingName ?? game.eco ?? 'Unknown opening'}</div>
        {game.analyzedAt && (
          <div className="small">
            {game.accuracy != null ? `Accuracy ${Math.round(game.accuracy)}%` : 'Analysed'}
          </div>
        )}
      </div>
      <div className="game-meta small">
        <div>{formatDate(game.endTime)}</div>
        <div className="muted">
          {timeControlLabel(game.timeControl)} · {game.myColor === 'white' ? 'White' : 'Black'}
        </div>
        <a href={game.url} target="_blank" rel="noreferrer" className="muted">
          chess.com
        </a>
      </div>
    </li>
  )
}

export function GamesPage() {
  const store = useStore()
  const [filter, setFilter] = useState<TimeClass | 'all'>('all')
  // The list is tagged with the filter it was loaded for, so switching filter
  // shows "Loading…" until the new list arrives.
  const [loaded, setLoaded] = useState<{ filter: TimeClass | 'all'; games: GameRecord[] } | null>(null)
  const games = loaded?.filter === filter ? loaded.games : null
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  return (
    <section>
      <h1>Games</h1>
      <div className="segmented" role="group" aria-label="Time control">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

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
          <ul className="game-list">
            {games.map((g) => (
              <GameRow key={g.url} game={g} />
            ))}
          </ul>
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
