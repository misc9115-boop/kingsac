import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { Link, useSearchParams } from 'react-router'
import { explainMove, primaryTag } from '../analysis/explain'
import { opponentGift, summarizeGame, type GameSummary, type SummaryPoint } from '../analysis/gameSummary'
import { LABEL_THRESHOLDS } from '../analysis/winPercent'
import { parseGamePgn, type ParsedMove } from '../chess/pgn'
import { timeControlLabel } from '../chesscom/convert'
import { BOARD_THEME, HIGHLIGHT } from '../components/boardTheme'
import { EvalGraph } from '../components/EvalGraph'
import { useStore } from '../data/context'
import type { Color, GameAnalysis, GameRecord, MoveRecord } from '../data/types'
import { moveNumber } from '../lib/format'
import { GROUP_OF, GROUP_TEXT } from '../insights/weaknesses'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const LABEL_NAME: Record<MoveRecord['label'], string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}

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

// Steps closer together than this count as a quick run (an arrow key held down).
const QUICK_STEP_MS = 100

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

// The board only redraws when what it shows changes, not on every render of the page.
const ReviewBoard = memo(function ReviewBoard({
  fen,
  move,
  record,
  showBetter,
  orientation,
}: {
  fen: string
  move: ParsedMove | null
  record: MoveRecord | undefined
  showBetter: boolean
  orientation: Color
}) {
  const better = showBetter && record
  const arrows = better
    ? [
        { startSquare: record.uci.slice(0, 2), endSquare: record.uci.slice(2, 4), color: 'rgba(240, 123, 107, 0.85)' },
        ...(record.bestMove
          ? [{ startSquare: record.bestMove.slice(0, 2), endSquare: record.bestMove.slice(2, 4), color: 'rgba(111, 194, 166, 0.9)' }]
          : []),
      ]
    : []
  const squareStyles: Record<string, React.CSSProperties> =
    move && !better
      ? {
          [move.uci.slice(0, 2)]: HIGHLIGHT.from,
          [move.uci.slice(2, 4)]: HIGHLIGHT.to,
        }
      : {}
  return (
    <Chessboard
      options={{
        ...BOARD_THEME,
        id: 'review',
        position: better ? record.fenBefore : fen,
        boardOrientation: orientation,
        allowDragging: false,
        arrows,
        squareStyles,
      }}
    />
  )
})

function Review({ url, startAt }: { url: string; startAt: number }) {
  const store = useStore()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  // ?ply=N opens the game at that move. You step forward one move at a time;
  // `reached` is the furthest position seen so far, and nothing after it is shown.
  const [index, setIndex] = useState(startAt)
  const [reached, setReached] = useState(startAt)
  const [showBetter, setShowBetter] = useState(false)
  // True while steps come faster than QUICK_STEP_MS apart (an arrow key held down).
  const [quick, setQuick] = useState(false)
  const lastStepAt = useRef(0)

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
      const now = performance.now()
      setQuick(now - lastStepAt.current < QUICK_STEP_MS)
      lastStepAt.current = now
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

  // During a quick run of steps the board follows at a lower priority, so the
  // steps become fewer board updates instead of one animation per step. (Each
  // step at full priority sets off the board's own updates; a fast enough run
  // made React warn about too many nested updates.) Single steps stay immediate.
  const deferredIndex = useDeferredValue(index)
  const deferredShowBetter = useDeferredValue(showBetter)
  const boardIndex = quick ? deferredIndex : index
  const boardShowBetter = quick ? deferredShowBetter : showBetter

  // Keep the current move in view inside the scrolling move list, without moving the page.
  const listRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = listRef.current
    const current = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!list || !current) return
    const top = current.offsetTop
    if (top < list.scrollTop || top + current.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top - list.clientHeight / 2
    }
  }, [index])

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

  const boardMove = boardIndex > 0 ? parsed.moves[boardIndex - 1] : null

  const pairs: { number: number; white?: number; black?: number }[] = []
  parsed.moves.slice(0, shownUpTo).forEach((m, i) => {
    const n = Math.ceil(m.ply / 2)
    if (!pairs.length || pairs[pairs.length - 1].number !== n) pairs.push({ number: n })
    pairs[pairs.length - 1][m.color] = i + 1
  })
  const toGo = last - shownUpTo
  const myMovesSoFar = [...byPly.values()].filter((m) => m.ply <= index)
  const mistakesSoFar = myMovesSoFar.filter((m) => m.label === 'mistake' || m.label === 'blunder').length
  const totalMoves = Math.ceil(last / 2)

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
    <section className="review wide stack-lg">
      <div className="review-head">
        <h1>
          vs {game.oppName} <span className={`result result-${game.result}`}>{game.result}</span>
        </h1>
        <ul className="chips" aria-label="About this game">
          <li className="chip">{timeControlLabel(game.timeControl)}</li>
          <li className="chip">{game.myColor === 'white' ? 'White' : 'Black'}</li>
          <li className="chip">{game.openingName ?? game.eco ?? 'Unknown opening'}</li>
          {game.accuracy != null && <li className="chip">Accuracy {Math.round(game.accuracy)}%</li>}
          <li>
            <a className="chip chip-link" href={game.url} target="_blank" rel="noreferrer">
              chess.com
            </a>
          </li>
        </ul>
      </div>

      <div className="review-layout">
        <div className="board-column">
          <div className="board">
            <ReviewBoard
              fen={fens[boardIndex]}
              move={boardMove}
              record={boardMove ? byPly.get(boardMove.ply) : undefined}
              showBetter={boardShowBetter}
              orientation={game.myColor}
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
          <div className="review-moves">
          {pairs.length > 0 && (
            <ol className="move-list" aria-label="Moves" ref={listRef}>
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
                <div className="coach-head">
                  <h2 className="coach-move">
                    {moveNumber(selected.ply)} {selected.san}
                    {record && LABEL_GLYPH[record.label]}
                  </h2>
                  <span className={`chip label-chip chip-${record?.label ?? 'opponent'}`}>
                    {record ? LABEL_NAME[record.label] : 'Opponent'}
                  </span>
                </div>
                {record && (
                  <div className="readout" aria-label={`Your winning chances went from ${pct(record.winBefore)} to ${pct(record.winAfter)}`}>
                    <div>
                      <span className="eyebrow">Before</span>
                      <span className="readout-value">{pct(record.winBefore)}</span>
                    </div>
                    <svg width="42" height="16" viewBox="0 0 42 16" aria-hidden="true">
                      <path d="M2 8h34M30 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" />
                    </svg>
                    <div className="readout-after">
                      <span className="eyebrow">After</span>
                      <span className={`readout-value label-${record.label}`}>{pct(record.winAfter)}</span>
                    </div>
                  </div>
                )}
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
                {explanation?.better && <p className="better-line">{explanation.better}</p>}
                {explanation?.tip && (
                  <p className="tip">
                    Tip: {explanation.tip}{' '}
                    <Link to={`/tips/${GROUP_TEXT[GROUP_OF[primaryTag(record?.tags)]].tipId}${tipQuery}`}>More</Link>
                  </p>
                )}
                {isMistake && record.bestMove && (
                  <button type="button" className="secondary" onClick={() => setShowBetter((v) => !v)}>
                    {showBetter ? 'Back to the game' : 'Show the better move'}
                  </button>
                )}
              </>
            )}
          </div>

          {analysis && (
            <div className="stat-tiles">
              <div className="stat-tile">
                <span className="eyebrow">Your moves</span>
                <span className="stat-value">{myMovesSoFar.length}</span>
              </div>
              <div className="stat-tile">
                <span className="eyebrow">Mistakes so far</span>
                <span className={`stat-value ${mistakesSoFar > 0 ? 'label-mistake' : ''}`}>{mistakesSoFar}</span>
              </div>
              <div className="stat-tile">
                <span className="eyebrow">Time on it</span>
                <span className="stat-value">
                  {record?.timeSpentMs != null ? `${(record.timeSpentMs / 1000).toFixed(1)}s` : '–'}
                </span>
              </div>
            </div>
          )}

          {summary && <SummaryCard summary={summary} result={game.result} onGo={go} tipQuery={tipQuery} />}

        </div>
      </div>

      {analysis && (
        <section className="card timeline" aria-label="Timeline">
          <div className="timeline-head">
            <span className="eyebrow">
              Your winning chances · move {Math.ceil(index / 2)} of {totalMoves}
            </span>
            <span className="eyebrow">
              {toGo > 0 ? `${toGo} half-${toGo === 1 ? 'move' : 'moves'} still hidden` : 'Whole game shown'}
            </span>
          </div>
          <EvalGraph
            evals={analysis.evals}
            myColor={game.myColor}
            current={index}
            marks={[...byPly.values()].map((m) => ({ ply: m.ply, label: m.label }))}
            onSelect={go}
            upTo={shownUpTo}
          />
          <div className="timeline-axis mono" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
              <span key={k}>{Math.max(1, Math.round((k / 7) * totalMoves))}</span>
            ))}
          </div>
        </section>
      )}
    </section>
  )
}
