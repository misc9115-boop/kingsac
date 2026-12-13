import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { Color } from '../data/types'
import { openingStats, PRINCIPLE_TEXT, principleStats, type OpeningRow } from '../insights/openings'
import { useAnalysed } from '../insights/useAnalysed'
import { createExplorer, moveStats, type Explorer, type ExplorerResult } from '../lichess/explorer'
import { disconnect, getToken, startConnect } from '../lichess/oauth'
import { moveNumber } from '../lib/format'

const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`)

function Record({ row }: { row: OpeningRow }) {
  return (
    <span className="record">
      <span className="result-win">{row.wins}W</span> <span className="result-draw">{row.draws}D</span>{' '}
      <span className="result-loss">{row.losses}L</span>
    </span>
  )
}

function RecordBar({ wins, draws, losses }: { wins: number; draws: number; losses: number }) {
  return (
    <span className="record-bar" aria-hidden="true">
      {wins > 0 && <span className="bar-win" style={{ flexGrow: wins }} />}
      {draws > 0 && <span className="bar-draw" style={{ flexGrow: draws }} />}
      {losses > 0 && <span className="bar-loss" style={{ flexGrow: losses }} />}
    </span>
  )
}

const score = (r: { wins: number; draws: number; games: number }) => (r.games ? (r.wins + r.draws / 2) / r.games : null)

// How long games stay in the book, one pip a move (up to 12).
function BookPips({ moves }: { moves: number }) {
  return (
    <span className="book-pips" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className={i < moves ? 'on' : undefined} />
      ))}
    </span>
  )
}

// Who played the first move off the dataset's lines.
function leftBy(share: number | null): string {
  if (share === null) return ''
  if (share === 1) return ', and you are always the one to leave it'
  if (share === 0) return ', and your opponent is always the one to leave it'
  return `, and you are the one to leave it in ${pct(share)} of games`
}

function reviewLink(url: string, ply: number) {
  return `/review?game=${encodeURIComponent(url)}&ply=${ply}`
}

function ExplorerPanel({ row, explorer, connected }: { row: OpeningRow; explorer: Explorer; connected: boolean }) {
  const [result, setResult] = useState<ExplorerResult | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const exit = row.commonExit
  if (!exit) return null

  async function check() {
    setState('loading')
    setError(null)
    try {
      setResult(await explorer.lookup(exit!.fenBefore))
      setState('idle')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setState('error')
    }
  }

  const whiteToMove = exit.fenBefore.split(' ')[1] === 'w'
  const total = result ? result.white + result.draws + result.black : 0
  const mine = result?.moves.find((m) => m.san === exit.san)

  return (
    <div className="stack">
      <p>
        {exit.count === 1 ? 'You left the book with' : 'You most often leave the book with'} <strong>{moveNumber(exit.ply)} {exit.san}</strong> ({exit.count}{' '}
        {exit.count === 1 ? 'game' : 'games'}
        {exit.label !== 'best' && exit.label !== 'good' ? `; the engine calls it ${exit.label === 'inaccuracy' ? 'an' : 'a'} ${exit.label}` : ''}
        ). <Link to={reviewLink(exit.example, exit.ply)}>See it in a game</Link>
      </p>
      {!connected ? (
        <p className="muted small">Connect Lichess on this page to see what other players do here.</p>
      ) : !result ? (
        <button type="button" className="secondary" onClick={() => void check()} disabled={state === 'loading'}>
          {state === 'loading' ? 'Asking Lichess…' : 'Compare with Lichess players'}
        </button>
      ) : total === 0 ? (
        <p>No rated Lichess Blitz or Rapid games under 1400 reached this position.</p>
      ) : (
        <>
          <p className="small">
            Lichess Blitz and Rapid games rated under 1400 from this position ({total.toLocaleString()} games).{' '}
            {mine
              ? `${exit.san} is played in ${pct(moveStats(result, mine, whiteToMove).share)} of them and scores ${pct(moveStats(result, mine, whiteToMove).score)}.`
              : `${exit.san} is not among the common moves here.`}
          </p>
          <table className="explorer">
            <thead>
              <tr>
                <th>Move</th>
                <th>Played</th>
                <th>Scores</th>
              </tr>
            </thead>
            <tbody>
              {result.moves.slice(0, 6).map((m) => {
                const s = moveStats(result, m, whiteToMove)
                return (
                  <tr key={m.uci} className={m.san === exit.san ? 'mine' : undefined}>
                    <td>{m.san}</td>
                    <td>{pct(s.share)}</td>
                    <td>{pct(s.score)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  )
}

function FamilyCard({
  row,
  explorer,
  connected,
  maxCost,
}: {
  row: OpeningRow
  explorer: Explorer
  connected: boolean
  maxCost: number
}) {
  const bookMoves = row.avgBookPlies !== null ? Math.max(1, Math.round(row.avgBookPlies / 2)) : null
  const sc = score(row)
  return (
    <details className="card opening">
      <summary>
        <span className="opening-title">
          <span className="opening-name">{row.key}</span>
          <span className="muted small">
            {row.games} {row.games === 1 ? 'game' : 'games'} · <Record row={row} />
          </span>
        </span>
        <span className="opening-score">
          <span className="mono">{sc === null ? '–' : pct(sc)}</span>
          <RecordBar wins={row.wins} draws={row.draws} losses={row.losses} />
        </span>
        <span className="opening-cost">
          {row.avgOpeningCost !== null ? (
            <>
              <span className="small">
                loses <span className="mono">{row.avgOpeningCost.toFixed(1)}%</span> a move
              </span>
              <span className="meter meter-warm" aria-hidden="true">
                <span style={{ width: `${Math.max(3, (row.avgOpeningCost / maxCost) * 100)}%` }} />
              </span>
            </>
          ) : (
            <span className="muted small">no opening moves analysed</span>
          )}
        </span>
        <span className="opening-chevron" aria-hidden="true" />
      </summary>
      <div className="stack">
        {bookMoves !== null && (
          <div className="book-depth">
            <BookPips moves={bookMoves} />
            <p>
              Your games stay in the book for about {bookMoves} {bookMoves === 1 ? 'move' : 'moves'}
              {leftBy(row.leftBookByMeShare)}.
            </p>
          </div>
        )}
        {row.commonFirstMistake && (
          <p>
            Repeated mistake: <strong>{moveNumber(row.commonFirstMistake.ply)} {row.commonFirstMistake.san}</strong> was your
            first mistake in {row.commonFirstMistake.count} games.{' '}
            <Link to={reviewLink(row.commonFirstMistake.example, row.commonFirstMistake.ply)}>Review one</Link>
          </p>
        )}
        <ExplorerPanel row={row} explorer={explorer} connected={connected} />
        {row.variations.length > 1 && (
          <table className="variations">
            <tbody>
              {row.variations.map((v) => (
                <tr key={v.key}>
                  <td>{v.key.includes(':') ? v.key.split(':')[1].trim() : v.key}</td>
                  <td>{v.games}</td>
                  <td>
                    <Record row={v} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </details>
  )
}

export function OpeningsPage({ explorer: injected }: { explorer?: Explorer }) {
  const { data, error } = useAnalysed()
  const [color, setColor] = useState<Color>('white')
  const [connected, setConnected] = useState(() => getToken() !== null)
  const explorer = useMemo(() => injected ?? createExplorer(), [injected])
  const rows = useMemo(() => (data ? openingStats(data.games, data.moves) : []), [data])
  const principles = useMemo(() => (data ? principleStats(data.games) : []), [data])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!data) return <p className="status">Loading…</p>

  const shown = rows.filter((r) => r.color === color)
  const habits = principles.filter((p) => p.games > 0)
  const maxCost = Math.max(0.1, ...shown.map((r) => r.avgOpeningCost ?? 0))
  const side = (c: Color) => {
    const gs = data.games.filter((g) => g.myColor === c)
    const t = { wins: 0, draws: 0, losses: 0, games: gs.length }
    for (const g of gs) {
      if (g.result === 'win') t.wins++
      else if (g.result === 'draw') t.draws++
      else t.losses++
    }
    return t
  }

  const lichessCard = (
    <div className="card stack">
      <span className="eyebrow accent">Lichess explorer</span>
      <h2>Compare with other players</h2>
      {connected ? (
        <>
          <p>Connected. The explorer shows how lower-rated Lichess players handle your positions.</p>
          <button
            type="button"
            className="secondary"
            onClick={() => void disconnect().then(() => setConnected(false))}
          >
            Disconnect Lichess
          </button>
        </>
      ) : (
        <>
          <p>
            Lichess's explorer needs you to sign in with a free Lichess account. kingsac only asks for
            basic access (no special permissions), and the key stays in this browser.
          </p>
          <button type="button" onClick={() => void startConnect().then((url) => window.location.assign(url))}>
            Connect Lichess
          </button>
        </>
      )}
    </div>
  )

  return (
    <section className="openings-page wide stack-lg">
      <div className="page-head">
        <h1>Openings</h1>
        {data.games.length > 0 && (
          <p className="muted">
            From {data.games.length} analysed games. Openings are named with Lichess's public-domain opening list.
          </p>
        )}
      </div>
      {data.games.length === 0 ? (
        <>
          <div className="card">
            <p>
              No analysed games yet. Import and analyse your games on the <Link to="/sync">Sync</Link> page.
            </p>
          </div>
          {lichessCard}
        </>
      ) : (
        <>
          <div className="colour-switch" role="group" aria-label="Colour">
            {(['white', 'black'] as const).map((c) => {
              const t = side(c)
              const sc = score(t)
              const name = c === 'white' ? 'White' : 'Black'
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={color === c}
                  aria-label={`As ${name} (${t.games} ${t.games === 1 ? 'game' : 'games'})`}
                  onClick={() => setColor(c)}
                >
                  <span className={`colour-swatch swatch-${c}`} aria-hidden="true" />
                  <span className="colour-text">
                    <span className="clock-label">As {name}</span>
                    <span className="clock-face">{sc === null ? '–' : pct(sc)}</span>
                    <span className="clock-sub">
                      score from {t.games} {t.games === 1 ? 'game' : 'games'} · {t.wins}W {t.draws}D {t.losses}L
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          <div className="openings-layout">
            <div className="stack">
              <div className="opening-legend eyebrow" aria-hidden="true">
                <span>Opening</span>
                <span>Score</span>
                <span>Win% given away a move</span>
              </div>
              {shown.length === 0 ? (
                <p>No analysed games as {color} yet.</p>
              ) : (
                shown.map((row) => (
                  <FamilyCard key={row.key} row={row} explorer={explorer} connected={connected} maxCost={maxCost} />
                ))
              )}
            </div>

            <div className="stack openings-side">
              {habits.length > 0 && (
                <div className="card stack">
                  <span className="eyebrow accent">Opening habits</span>
                  <h2>What your first moves do</h2>
                  <p className="muted small">From all your analysed games, as White and as Black.</p>
                  <ul className="habit-tiles">
                    {habits.map((h) => (
                      <li key={h.flag}>
                        <span className="habit-share mono">{pct(h.share)}</span>
                        <span className="habit-body">
                          <strong>{PRINCIPLE_TEXT[h.flag].title}</strong>
                          <span className="small">
                            {h.games} {h.games === 1 ? 'game' : 'games'}
                            {h.lossShare !== null && `, lost ${pct(h.lossShare)} of them`}.
                          </span>
                          <span className="muted small">{PRINCIPLE_TEXT[h.flag].tip}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link className="small" to="/tips/opening-principles">
                    Tips: opening principles
                  </Link>
                </div>
              )}
              {lichessCard}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
