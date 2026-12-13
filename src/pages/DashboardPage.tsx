import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { HeatBoard } from '../components/HeatBoard'
import { TimeFilterSwitch } from '../components/TimeFilterSwitch'
import { TAG_TITLE } from '../analysis/explain'
import type { GameRecord } from '../data/types'
import { endgameStats, type GameRef } from '../insights/endgames'
import { lostSquares, topSquares } from '../insights/heatmap'
import { LOW_CLOCK_SHARE, RUSHED_MS, timeStats, type Bucket } from '../insights/time'
import { useAnalysed } from '../insights/useAnalysed'
import { GROUP_TEXT, rankWeaknesses, tipFor } from '../insights/weaknesses'
import { moveNumber } from '../lib/format'
import { loadTimeFilter, saveTimeFilter, timeFilterLabel, type TimeFilter } from '../lib/timeFilter'

const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`)
const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`
const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)
const RESULT_WORD = { win: 'won', draw: 'drew', loss: 'lost' } as const
const TAPE_GAMES = 10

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

function Gauge({ label, value, note, tone }: { label: string; value: string; note: string; tone?: 'amber' | 'green' }) {
  return (
    <div className={`gauge ${tone ?? ''}`}>
      <span className="eyebrow">{label}</span>
      <span className="gauge-value">{value}</span>
      <span className="gauge-note">{note}</span>
    </div>
  )
}

// The newest games as bars: height is my accuracy, colour the result.
function GameTape({ games }: { games: GameRecord[] }) {
  const newest = [...games].sort((a, b) => b.endTime.localeCompare(a.endTime)).slice(0, TAPE_GAMES)
  return (
    <section className="card stack">
      <div className="panel-head">
        <h2>Latest games</h2>
        <span className="eyebrow">Bar height = your accuracy · newest first</span>
      </div>
      <ol className="tape">
        {newest.map((g) => {
          const acc = g.accuracy == null ? null : Math.round(g.accuracy)
          return (
            <li key={g.url}>
              <Link
                to={`/review?game=${encodeURIComponent(g.url)}`}
                aria-label={`vs ${g.oppName}, you ${RESULT_WORD[g.result]}, accuracy ${acc ?? 'not known'}${acc === null ? '' : '%'}`}
              >
                <span className="tape-value">{acc === null ? '–' : `${acc}%`}</span>
                <span className={`tape-bar result-${g.result}`} style={{ height: `${Math.max(4, (acc ?? 0) * 1.4)}px` }} />
                <span className="tape-name">
                  {g.result[0].toUpperCase()} · {g.oppName}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
    </section>
  )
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
  const counts = useMemo(() => {
    const games = all?.games ?? []
    const n = (t: TimeFilter) => games.filter((g) => t === 'all' || g.timeClass === t).length
    return { all: n('all'), blitz: n('blitz'), rapid: n('rapid'), daily: n('daily') }
  }, [all])
  const endgames = useMemo(() => (data ? endgameStats(data.games, data.moves) : null), [data])
  const clock = useMemo(() => (data ? timeStats(data.games, data.moves) : null), [data])
  const weaknesses = useMemo(() => (data ? rankWeaknesses(data.games, data.moves) : []), [data])
  const lost = useMemo(() => (data ? lostSquares(data.moves) : new Map<string, number>()), [data])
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
  const top = weaknesses[0]
  const maxCost = Math.max(...weaknesses.map((w) => w.costPerGame), 0.1)
  const hottest = topSquares(lost, 1)[0]
  const accuracies = data.games.map((g) => g.accuracy).filter((a): a is number => a != null)
  const avgAccuracy = accuracies.length ? Math.round(accuracies.reduce((a, b) => a + b, 0) / accuracies.length) : null
  const record = { win: 0, draw: 0, loss: 0 }
  for (const g of data.games) record[g.result]++

  return (
    <section className="home wide stack-lg">
      <div className="page-head">
        <h1>Home</h1>
        {data.games.length > 0 && (
        <p className="muted small">
          {tc === 'all'
            ? `From ${data.games.length} analysed games of the ${data.inScope} newest.`
            : `From ${plural(data.games.length, `analysed ${timeFilterLabel(tc)} game`)}.`}{' '}
          Trends are on the <Link to="/progress">Progress</Link> page.
        </p>
        )}
      </div>
      <TimeFilterSwitch value={tc} onChange={choose} counts={counts} />

      {data.games.length === 0 && (
        <div className="card">
          <p>No analysed {timeFilterLabel(tc)} games yet. Pick another time control, or analyse some on the <Link to="/sync">Sync</Link> page.</p>
        </div>
      )}

      {data.games.length > 0 && (
        <>
          <div className="home-grid">
            <section className="card stack heat-panel">
              <span className="eyebrow accent">Where your pieces get taken</span>
              <h2 className="panel-title">
                {hottest
                  ? `Your pieces are left to be taken most on ${hottest.square}.`
                  : 'No piece of yours was left to be taken in these games.'}
              </h2>
              <HeatBoard counts={lost} label="Squares where a mistake left one of your pieces to be taken" />
              <p className="muted small">
                Each number is how often a mistake or blunder left one of your pieces on that square to be taken, in{' '}
                {plural(data.games.length, 'game')}.
              </p>
            </section>

            <div className="stack-lg">
              {weaknesses.length > 0 && top && (
                <section className="card stack">
                  <div className="panel-head">
                    <h2>What to work on</h2>
                    <span className="eyebrow">Win% lost per game</span>
                  </div>
                  <ol className="cost-bars">
                    {weaknesses.map((w, i) => (
                      <li key={w.group}>
                        <Link to={`/tips/${GROUP_TEXT[w.group].tipId}${tipQuery}`}>{GROUP_TEXT[w.group].title}</Link>
                        <span className="cost-track" aria-hidden="true">
                          <span className={`cost-fill ${i === 0 ? 'top' : ''}`} style={{ width: `${(w.costPerGame / maxCost) * 100}%` }} />
                        </span>
                        <span className="cost-value">{w.costPerGame.toFixed(1)}</span>
                        <span className="cost-detail">
                          {plural(w.count, 'mistake')}, {w.blunders} {w.blunders === 1 ? 'blunder' : 'blunders'}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <div className="top-fix">
                    <span className="eyebrow accent">First fix: {GROUP_TEXT[top.group].title}</span>
                    <p>{tipFor(top.group, tc)}</p>
                    <div className="link-row small">
                      <Link to={`/tips/${GROUP_TEXT[top.group].tipId}${tipQuery}`}>Read the tip</Link>
                      <Link to={`/review?game=${encodeURIComponent(top.worst.gameUrl)}&ply=${top.worst.ply}`}>
                        Worst example: {moveNumber(top.worst.ply)} {top.worst.san}
                      </Link>
                      <Link to="/practice">Practise</Link>
                    </div>
                  </div>
                </section>
              )}

              <div className="gauges">
                <Gauge
                  label="Average accuracy"
                  value={avgAccuracy === null ? '–' : `${avgAccuracy}%`}
                  note={`${record.win} won · ${record.draw} drawn · ${record.loss} lost`}
                />
                <Gauge
                  label="Wins converted"
                  value={converted ? `${endgames.wonFromWinning}/${converted}` : '–'}
                  note={converted ? `${plural(endgames.failedConversions.length, 'winning game')} got away` : 'No clearly won games yet'}
                  tone="amber"
                />
                {clock.games > 0 && clock.rushed.rate !== null ? (
                  <Gauge
                    label="Errors when rushed"
                    value={pct(clock.rushed.rate)}
                    note={`vs ${pct(clock.normal.rate)} on your other moves`}
                    tone="green"
                  />
                ) : (
                  <Gauge label="Lost positions saved" value={String(endgames.saves.length)} note="Clearly losing, still drew or won" tone="green" />
                )}
              </div>
            </div>
          </div>

          <GameTape games={data.games} />

          <div className="home-details">
            <section className="card stack">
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
                <strong>Converting wins:</strong> you were clearly winning (+3 or better) in {plural(converted, 'game')} and
                won {endgames.wonFromWinning}.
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
            </section>

            {tc !== 'daily' && (
              <section className="card stack">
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
              </section>
            )}
          </div>
        </>
      )}
    </section>
  )
}
