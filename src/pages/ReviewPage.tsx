import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { Link, useSearchParams } from 'react-router'
import { explainMove, primaryTag, TAG_TITLE } from '../analysis/explain'
import { parseGamePgn } from '../chess/pgn'
import { timeControlLabel } from '../chesscom/convert'
import { EvalGraph } from '../components/EvalGraph'
import { useStore } from '../data/context'
import type { GameAnalysis, GameRecord, MoveRecord } from '../data/types'
import { moveNumber } from '../lib/format'
import { GROUP_OF, GROUP_TEXT } from '../insights/weaknesses'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const LABEL_GLYPH: Partial<Record<MoveRecord['label'], string>> = {
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
}

interface Loaded {
  url: string
  game: GameRecord | null
  analysis: GameAnalysis | null
  moves: MoveRecord[]
}

export function ReviewPage() {
  const store = useStore()
  const [params] = useSearchParams()
  const url = params.get('game') ?? ''
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  // ?ply=N opens the game at that move.
  const [index, setIndex] = useState(() => Math.max(0, Number(params.get('ply')) || 0))
  const [showBetter, setShowBetter] = useState(false)

  useEffect(() => {
    Promise.all([store.getGame(url), store.getAnalysis(url)])
      .then(([game, result]) =>
        setLoaded({ url, game, analysis: result?.analysis ?? null, moves: result?.moves ?? [] }),
      )
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [store, url])

  const game = loaded?.url === url ? loaded.game : null
  const parsed = useMemo(() => {
    if (!game) return null
    try {
      return parseGamePgn(game.pgn)
    } catch {
      return null
    }
  }, [game])
  const fens = useMemo(
    () => (parsed ? [parsed.moves[0]?.fenBefore ?? START_FEN, ...parsed.moves.map((m) => m.fenAfter)] : []),
    [parsed],
  )
  const byPly = useMemo(
    () => new Map((loaded?.url === url ? loaded.moves : []).map((m) => [m.ply, m])),
    [loaded, url],
  )

  const go = useCallback(
    (i: number) => {
      setIndex(Math.max(0, Math.min(fens.length - 1, i)))
      setShowBetter(false)
    },
    [fens.length],
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'ArrowLeft') go(index - 1)
      else if (e.key === 'ArrowRight') go(index + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, index])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!loaded || loaded.url !== url) return <p className="status">Loading…</p>
  if (!game) {
    return (
      <section>
        <h1>Game review</h1>
        <p>That game is not in your imported games. <Link to="/games">Back to games</Link></p>
      </section>
    )
  }
  if (!parsed) {
    return (
      <section>
        <h1>Game review</h1>
        <p>This game's moves could not be read.</p>
      </section>
    )
  }

  const analysis = loaded.analysis
  const selected = index > 0 ? parsed.moves[index - 1] : null
  const record = selected ? byPly.get(selected.ply) : undefined
  const explanation = record ? explainMove(record) : null
  const isMistake = record && record.label !== 'best' && record.label !== 'good'
  const mistakes = [...byPly.values()].filter((m) => m.label === 'mistake' || m.label === 'blunder')

  const boardFen = showBetter && record ? record.fenBefore : fens[index]
  const arrows =
    showBetter && record
      ? [
          { startSquare: record.uci.slice(0, 2), endSquare: record.uci.slice(2, 4), color: 'rgba(200, 40, 40, 0.8)' },
          ...(record.bestMove
            ? [{ startSquare: record.bestMove.slice(0, 2), endSquare: record.bestMove.slice(2, 4), color: 'rgba(30, 140, 70, 0.85)' }]
            : []),
        ]
      : []
  const squareStyles: Record<string, React.CSSProperties> =
    selected && !showBetter
      ? {
          [selected.uci.slice(0, 2)]: { background: 'rgba(255, 210, 0, 0.35)' },
          [selected.uci.slice(2, 4)]: { background: 'rgba(255, 210, 0, 0.5)' },
        }
      : {}

  const pairs: { number: number; white?: number; black?: number }[] = []
  parsed.moves.forEach((m, i) => {
    const n = Math.ceil(m.ply / 2)
    if (!pairs.length || pairs[pairs.length - 1].number !== n) pairs.push({ number: n })
    pairs[pairs.length - 1][m.color] = i + 1
  })

  function moveButton(position: number | undefined) {
    if (position === undefined) return <span />
    const move = parsed!.moves[position - 1]
    const r = byPly.get(move.ply)
    return (
      <button
        type="button"
        className={`move ${r ? `label-${r.label}` : ''}`}
        aria-current={position === index ? 'true' : undefined}
        onClick={() => go(position)}
      >
        {move.san}
        {r && LABEL_GLYPH[r.label]}
      </button>
    )
  }

  return (
    <section className="review">
      <h1>
        vs {game.oppName} <span className={`result result-${game.result}`}>{game.result}</span>
      </h1>
      <p className="muted small">
        {game.openingName ?? game.eco ?? 'Unknown opening'} · {timeControlLabel(game.timeControl)} ·{' '}
        {game.myColor === 'white' ? 'White' : 'Black'}
        {game.accuracy != null && ` · accuracy ${Math.round(game.accuracy)}%`} ·{' '}
        <a href={game.url} target="_blank" rel="noreferrer">
          chess.com
        </a>
      </p>

      <div className="review-layout">
        <div className="board-column">
          <div className="board">
            <Chessboard
              options={{
                id: 'review',
                position: boardFen,
                boardOrientation: game.myColor,
                allowDragging: false,
                arrows,
                squareStyles,
              }}
            />
          </div>
          <div className="board-controls">
            <button type="button" className="secondary" onClick={() => go(0)} aria-label="Start">
              «
            </button>
            <button type="button" className="secondary" onClick={() => go(index - 1)} aria-label="Previous move">
              ‹
            </button>
            <button type="button" className="secondary" onClick={() => go(index + 1)} aria-label="Next move">
              ›
            </button>
            <button type="button" className="secondary" onClick={() => go(fens.length - 1)} aria-label="End">
              »
            </button>
          </div>
          {analysis && (
            <EvalGraph
              evals={analysis.evals}
              myColor={game.myColor}
              current={index}
              marks={[...byPly.values()].map((m) => ({ ply: m.ply, label: m.label }))}
              onSelect={go}
            />
          )}
        </div>

        <div className="side-column stack">
          {!analysis && (
            <div className="card">
              <p>
                This game is not analysed yet. Run the engine on the <Link to="/sync">Sync</Link> page to
                see mistakes and explanations.
              </p>
            </div>
          )}

          {selected && (
            <div className="card stack" aria-live="polite">
              <h2>
                {moveNumber(selected.ply)} {selected.san}
                {record && LABEL_GLYPH[record.label]}
              </h2>
              {!record && <p className="muted">Your opponent's move.</p>}
              {explanation && <p className={`label-${record!.label}`}><strong>{explanation.title}</strong></p>}
              {explanation?.lines.map((line, i) => <p key={i}>{line}</p>)}
              {explanation?.better && <p>{explanation.better}</p>}
              {explanation?.tip && (
                <p className="tip">
                  Tip: {explanation.tip}{' '}
                  <Link to={`/tips/${GROUP_TEXT[GROUP_OF[primaryTag(record?.tags)]].tipId}`}>More</Link>
                </p>
              )}
              {record?.timeSpentMs != null && (
                <p className="muted small">Time spent: {(record.timeSpentMs / 1000).toFixed(1)} s</p>
              )}
              {isMistake && record.bestMove && (
                <button type="button" className="secondary" onClick={() => setShowBetter((v) => !v)}>
                  {showBetter ? 'Back to the game' : 'Show the better move'}
                </button>
              )}
            </div>
          )}

          {analysis && (
            <div className="card stack">
              <h2>Your mistakes</h2>
              {mistakes.length === 0 ? (
                <p>No mistakes or blunders in this game.</p>
              ) : (
                <ul className="mistake-list">
                  {mistakes.map((m) => (
                    <li key={m.ply}>
                      <button type="button" className="link-button" onClick={() => go(m.ply)}>
                        {moveNumber(m.ply)} {m.san}
                        {LABEL_GLYPH[m.label]}
                      </button>{' '}
                      <span className="muted">{TAG_TITLE[primaryTag(m.tags)]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <ol className="move-list" aria-label="Moves">
            {pairs.map((p) => (
              <li key={p.number}>
                <span className="move-number">{p.number}.</span>
                {moveButton(p.white)}
                {moveButton(p.black)}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
