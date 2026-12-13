import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { Link, useSearchParams } from 'react-router'
import { explainMove, primaryTag } from '../analysis/explain'
import { opponentGift, summarizeGame, type GameSummary, type SummaryPoint } from '../analysis/gameSummary'
import { LABEL_THRESHOLDS } from '../analysis/winPercent'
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

// A new game or ?ply= link starts the walk-through afresh.
export function ReviewPage() {
  const [params] = useSearchParams()
  const url = params.get('game') ?? ''
  const ply = Math.max(0, Number(params.get('ply')) || 0)
  return <Review key={`${url}|${ply}`} url={url} startAt={ply} />
}

const pct = (x: number) => `${Math.round(x)}%`

function PointList({ points, onGo, tipQuery }: { points: SummaryPoint[]; onGo: (ply: number) => void; tipQuery: string }) {
  return (
    <ul className="summary-points">
      {points.map((p, i) => (
        <li key={i}>
          {p.text}
          {(p.ply !== undefined || p.tipId) && (
            <span className="link-row small">
              {p.ply !== undefined && (
                <button type="button" className="link-button" onClick={() => onGo(p.ply!)}>
                  Go to {moveNumber(p.ply)}
                </button>
              )}
              {p.tipId && <Link to={`/tips/${p.tipId}${tipQuery}`}>Tip</Link>}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

function SummaryCard({
  summary,
  result,
  onGo,
  tipQuery,
}: {
  summary: GameSummary
  result: GameRecord['result']
  onGo: (ply: number) => void
  tipQuery: string
}) {
  const c = summary.counts
  return (
    <div className="card stack game-summary">
      <h2>Game summary</h2>
      <p>
        You {result === 'win' ? 'won' : result === 'draw' ? 'drew' : 'lost'}. Your moves: {c.best} best, {c.good} good,{' '}
        <span className="label-inaccuracy">{c.inaccuracy} inaccuracies</span>,{' '}
        <span className="label-mistake">{c.mistake} mistakes</span>,{' '}
        <span className="label-blunder">{c.blunder} blunders</span>.
      </p>
      <h3>What you did well</h3>
      {summary.good.length > 0 ? (
        <PointList points={summary.good} onGo={onGo} tipQuery={tipQuery} />
      ) : (
        <p className="muted">Nothing stood out as a strength in this game.</p>
      )}
      <h3>Biggest problems</h3>
      {summary.problems.length > 0 ? (
        <PointList points={summary.problems} onGo={onGo} tipQuery={tipQuery} />
      ) : (
        <p className="muted">No big problems in this game.</p>
      )}
    </div>
  )
}

function Review({ url, startAt }: { url: string; startAt: number }) {
  const store = useStore()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  // ?ply=N opens the game at that move. You step forward one move at a time;
  // `reached` is the furthest position seen so far, and nothing after it is shown.
  const [index, setIndex] = useState(startAt)
  const [reached, setReached] = useState(startAt)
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
      const j = Math.max(0, Math.min(fens.length - 1, i))
      setIndex(j)
      setReached((r) => Math.max(r, j))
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
  const last = fens.length - 1
  const shownUpTo = Math.min(reached, last)
  const selected = index > 0 ? parsed.moves[index - 1] : null
  const record = selected ? byPly.get(selected.ply) : undefined
  const explanation = record ? explainMove(record) : null
  const isMistake = record && record.label !== 'best' && record.label !== 'good'
  const gift = selected && !record && analysis ? opponentGift(analysis.evals, selected.ply, game.myColor) : null
  const giftSize = gift ? gift.after - gift.before : 0
  const tipQuery = `?tc=${game.timeClass}`
  const atEnd = index === last
  const summary = atEnd && analysis ? summarizeGame({ ...game, insights: game.insights ?? analysis.insights }, [...byPly.values()], analysis.evals) : null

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
  parsed.moves.slice(0, shownUpTo).forEach((m, i) => {
    const n = Math.ceil(m.ply / 2)
    if (!pairs.length || pairs[pairs.length - 1].number !== n) pairs.push({ number: n })
    pairs[pairs.length - 1][m.color] = i + 1
  })
  const toGo = last - shownUpTo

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
            <button type="button" onClick={() => go(index + 1)} aria-label="Next move" disabled={atEnd}>
              ›
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => go(shownUpTo)}
              aria-label="Back to the furthest move you reached"
              title="Back to the furthest move you reached"
              disabled={index === shownUpTo}
            >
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
              upTo={shownUpTo}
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

          <div className="card stack coach" aria-live="polite">
            {!selected ? (
              <>
                <h2>Start of the game</h2>
                <p>
                  Go through the game one move at a time with › or the right arrow key.
                  {analysis && " Each of your moves is explained when you reach it, and there's a summary at the end."}
                </p>
              </>
            ) : (
              <>
                <h2>
                  {moveNumber(selected.ply)} {selected.san}
                  {record && LABEL_GLYPH[record.label]}
                </h2>
                {!record && <p className="muted">Your opponent's move.</p>}
                {gift && giftSize >= LABEL_THRESHOLDS.mistake && (
                  <p className="tip">
                    {giftSize >= LABEL_THRESHOLDS.blunder ? 'A big mistake by your opponent' : 'A mistake by your opponent'}:
                    your winning chances went from {pct(gift.before)} to {pct(gift.after)}. Look for the best reply
                    before you go on.
                  </p>
                )}
                {explanation && <p className={`label-${record!.label}`}><strong>{explanation.title}</strong></p>}
                {explanation?.lines.map((line, i) => <p key={i}>{line}</p>)}
                {explanation?.better && <p>{explanation.better}</p>}
                {explanation?.tip && (
                  <p className="tip">
                    Tip: {explanation.tip}{' '}
                    <Link to={`/tips/${GROUP_TEXT[GROUP_OF[primaryTag(record?.tags)]].tipId}${tipQuery}`}>More</Link>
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
              </>
            )}
          </div>

          {summary && <SummaryCard summary={summary} result={game.result} onGo={go} tipQuery={tipQuery} />}

          {pairs.length > 0 && (
            <ol className="move-list" aria-label="Moves">
              {pairs.map((p) => (
                <li key={p.number}>
                  <span className="move-number">{p.number}.</span>
                  {moveButton(p.white)}
                  {moveButton(p.black)}
                </li>
              ))}
            </ol>
          )}
          {toGo > 0 && (
            <p className="muted small">
              {toGo} {toGo === 1 ? 'move' : 'moves'} to go{analysis ? ' before the summary' : ''}.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
