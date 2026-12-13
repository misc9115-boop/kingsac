import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { TimeFilterSwitch } from '../components/TimeFilterSwitch'
import { TAG_TITLE } from '../analysis/explain'
import { endgameStats, type GameRef } from '../insights/endgames'
import { LOW_CLOCK_SHARE, RUSHED_MS, timeStats, type Bucket } from '../insights/time'
import { useAnalysed } from '../insights/useAnalysed'
import { GROUP_TEXT, rankWeaknesses, tipFor } from '../insights/weaknesses'
import { moveNumber } from '../lib/format'
import { loadTimeFilter, saveTimeFilter, timeFilterLabel, type TimeFilter } from '../lib/timeFilter'

const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`)
const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`
const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)

function GameLinks({ games }: { games: GameRef[] }) {
  if (games.length === 0) return null
  return (
    <ul className="game-links">
      {games.slice(0, 5).map((g) => (
        <li key={g.url}>
          <Link to={`/review?game=${encodeURIComponent(g.url)}`}>
            vs {g.oppName}, {new Date(g.endTime).toLocaleDateString()}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function rateText(b: Bucket) {
  return b.rate === null ? 'no moves' : `${pct(b.rate)} of ${b.moves} moves were mistakes or blunders`
}

export function DashboardPage() {
  const { data: all, error } = useAnalysed()
  const [tc, setTc] = useState<TimeFilter>(loadTimeFilter)
  const data = useMemo(() => {
    if (!all || tc === 'all') return all
    const games = all.games.filter((g) => g.timeClass === tc)
    const urls = new Set(games.map((g) => g.url))
    return { ...all, games, moves: all.moves.filter((m) => urls.has(m.gameUrl)) }
  }, [all, tc])
  const endgames = useMemo(() => (data ? endgameStats(data.games, data.moves) : null), [data])
  const clock = useMemo(() => (data ? timeStats(data.games, data.moves) : null), [data])
  const weaknesses = useMemo(() => (data ? rankWeaknesses(data.games, data.moves) : []), [data])
  const choose = (f: TimeFilter) => {
    setTc(f)
    saveTimeFilter(f)
  }
  const tipQuery = tc === 'all' ? '' : `?tc=${tc}`

  if (error) return <p role="alert" className="error">{error}</p>
  if (!all || !data || !endgames || !clock) return <p className="status">Loading…</p>

  if (all.games.length === 0) {
    return (
      <section className="stack">
        <h1>Home</h1>
        <div className="card">
          <p>
            Nothing to show yet. Import and analyse your games on the <Link to="/sync">Sync</Link> page,
            then come back here.
          </p>
        </div>
      </section>
    )
  }

  const converted = endgames.wonFromWinning + endgames.failedConversions.length

  return (
    <section className="stack">
      <h1>Home</h1>
      <TimeFilterSwitch value={tc} onChange={choose} />
      {data.games.length > 0 && (
      <p className="muted small">
        {tc === 'all'
          ? `From ${data.games.length} analysed games of the ${data.inScope} newest.`
          : `From ${plural(data.games.length, `analysed ${timeFilterLabel(tc)} game`)}.`}{' '}
        Trends are on the <Link to="/progress">Progress</Link> page.
      </p>
      )}

      {data.games.length === 0 && (
        <div className="card">
          <p>No analysed {timeFilterLabel(tc)} games yet. Pick another time control, or analyse some on the <Link to="/sync">Sync</Link> page.</p>
        </div>
      )}

      {weaknesses.length > 0 && (
        <div className="card stack">
          <h2>What to work on</h2>
          <p className="muted small">Your mistakes and blunders by kind, ranked by how much winning chance they cost.</p>
          <ol className="weaknesses">
            {weaknesses.slice(0, 3).map((w) => {
              const text = GROUP_TEXT[w.group]
              return (
                <li key={w.group}>
                  <strong>{text.title}</strong>
                  <div className="small">
                    {w.count} {w.count === 1 ? 'mistake' : 'mistakes'} ({w.blunders}{' '}
                    {w.blunders === 1 ? 'blunder' : 'blunders'}) in {data.games.length} games, about{' '}
                    {w.costPerGame.toFixed(1)} win% points a game.
                  </div>
                  <p>{tipFor(w.group, tc)}</p>
                  <div className="link-row small">
                    <Link to={`/tips/${text.tipId}${tipQuery}`}>Read the tip</Link>
                    <Link to={`/review?game=${encodeURIComponent(w.worst.gameUrl)}&ply=${w.worst.ply}`}>
                      Worst example: {moveNumber(w.worst.ply)} {w.worst.san}
                    </Link>
                    <Link to="/practice">Practise</Link>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      )}

      {data.games.length > 0 && (
      <>
      <div className="card stack">
        <h2>Endgames</h2>
        <p>
          {endgames.reachedEndgame} of {endgames.analysed} games reached an endgame. You made{' '}
          {endgames.endgameMistakes} mistakes or blunders in {endgames.endgameMovesPlayed} endgame moves
          {endgames.endgameMovesPlayed > 0 && ` (${pct(endgames.endgameMistakes / endgames.endgameMovesPlayed)})`}.
        </p>
        {endgames.topEndgameTags.length > 0 && (
          <p>
            Most common there:{' '}
            {endgames.topEndgameTags.map((t) => `${TAG_TITLE[t.tag]} (${t.count})`).join(', ')}.
          </p>
        )}
        <p>
          <strong>Converting wins:</strong> you were clearly winning (+3 or better) in {plural(converted, 'game')} and won{' '}
          {endgames.wonFromWinning}.
          {endgames.failedConversions.length > 0 && ' Games that got away:'}
        </p>
        <GameLinks games={endgames.failedConversions} />
        <p>
          <strong>Saves:</strong> you were clearly losing (−3 or worse) and still drew or won {endgames.saves.length}{' '}
          {endgames.saves.length === 1 ? 'game' : 'games'}.
        </p>
        <p>
          <strong>Lost level endgames:</strong> {plural(endgames.lostEqualEndgames.length, 'game')} reached the
          endgame about level (within one pawn) and you lost.
        </p>
        <GameLinks games={endgames.lostEqualEndgames} />
        {endgames.badPawnEndingTrades.length > 0 && (
          <p>
            <strong>Trades into lost pawn endings:</strong> {endgames.badPawnEndingTrades.length} times a capture of
            yours led to a king-and-pawn ending you were then losing. Count the pawns and check who reaches a
            square first before trading the last pieces.
          </p>
        )}
        <Link className="small" to={`/tips/endgames${tipQuery}`}>
          Tips: winning won positions
        </Link>
      </div>

      {tc !== 'daily' && (
      <div className="card stack">
        <h2>Clock</h2>
        {clock.games === 0 ? (
          <p>No analysed Blitz or Rapid games with clock times yet.</p>
        ) : (
          <>
            <p>From {plural(clock.games, tc === 'all' ? 'Blitz and Rapid game' : `${timeFilterLabel(tc)} game`)}.</p>
            <ul className="habits">
              <li>
                <strong>Rushed moves</strong> (under {RUSHED_MS / 1000} seconds): {rateText(clock.rushed)}.
              </li>
              <li>
                <strong>Time trouble</strong> (under {LOW_CLOCK_SHARE * 100}% of your starting time):{' '}
                {rateText(clock.lowClock)}.
              </li>
              <li>
                <strong>Other moves</strong>: {rateText(clock.normal)}.
              </li>
            </ul>
            <p>
              You lost {clock.timeoutLosses} of your {clock.lossesTotal} losses on time, and your clock fell below{' '}
              {LOW_CLOCK_SHARE * 100}% in {clock.gamesBelowLowClock} of {clock.games} games.
            </p>
            <p>
              Average time per move: {seconds(clock.avgOpeningMoveMs)} in the opening, {seconds(clock.avgLaterMoveMs)}{' '}
              after it.
            </p>
            <Link className="small" to={`/tips/clock${tipQuery}`}>
              Tips: using your clock
            </Link>
          </>
        )}
      </div>
      )}
      </>
      )}
    </section>
  )
}
