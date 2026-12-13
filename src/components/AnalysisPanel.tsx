import { useCallback, useEffect, useRef, useState } from 'react'
import {
  analyzeBatch,
  DEFAULT_DEPTH,
  DEPTH_CHOICES,
  gamesToAnalyze,
  type BatchEvent,
} from '../analysis/analyzeBatch'
import type { PositionEvaluator } from '../analysis/analyzeGame'
import { useStore } from '../data/context'
import type { GameRecord } from '../data/types'
import { startBrowserEngine } from '../engine/browserEngine'
import { formatDuration } from '../lib/format'

export type RunningEngine = PositionEvaluator & { terminate(): void }

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

interface Progress {
  gameIndex: number
  gameTotal: number
  game: GameRecord | null
  positionsDone: number
  positionsTotal: number
  etaMs: number | null
}

export function AnalysisPanel({
  perControl,
  reloadKey,
  startEngine = startBrowserEngine,
}: {
  perControl: number
  // Changes when games were imported, so the counts are read again.
  reloadKey: unknown
  startEngine?: () => Promise<RunningEngine>
}) {
  const store = useStore()
  const [scope, setScope] = useState<{ pending: GameRecord[]; inScope: number } | null>(null)
  const [depth, setDepth] = useState(DEFAULT_DEPTH)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [summary, setSummary] = useState<string | null>(null)
  const [failures, setFailures] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const engineRef = useRef<RunningEngine | null>(null)

  const load = useCallback(
    () => gamesToAnalyze(store, perControl).then(setScope),
    [store, perControl],
  )

  useEffect(() => {
    load().catch((e: unknown) => setError(messageOf(e)))
  }, [load, reloadKey])

  // Stop the engine if the page is left mid-run.
  useEffect(
    () => () => {
      abortRef.current?.abort()
      engineRef.current?.terminate()
    },
    [],
  )

  async function run() {
    if (!scope || scope.pending.length === 0) return
    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setError(null)
    setSummary(null)
    setFailures([])
    setProgress({
      gameIndex: 0,
      gameTotal: scope.pending.length,
      game: null,
      positionsDone: 0,
      positionsTotal: 1,
      etaMs: null,
    })
    const onEvent = (event: BatchEvent) => {
      if (event.type === 'game') {
        setProgress((p) => p && { ...p, gameIndex: event.index, gameTotal: event.total, game: event.game })
      } else if (event.type === 'progress') {
        setProgress((p) => p && { ...p, ...event })
      } else {
        setFailures((f) => [...f, `${event.game.url}: ${event.message}`])
      }
    }
    try {
      const engine = await startEngine()
      engineRef.current = engine
      const result = await analyzeBatch({
        store,
        engine,
        games: scope.pending,
        depth,
        signal: controller.signal,
        onEvent,
      })
      setSummary(
        `${result.stopped ? 'Stopped' : 'Done'}: analysed ${result.analyzed} games` +
          (result.failed > 0 ? `, ${result.failed} could not be read` : '') +
          '.',
      )
    } catch (e) {
      setError(messageOf(e))
    } finally {
      engineRef.current?.terminate()
      engineRef.current = null
      abortRef.current = null
      setRunning(false)
      setProgress(null)
      await load().catch(() => {})
    }
  }

  function stop() {
    abortRef.current?.abort()
  }

  if (!scope) return <p className="status">Loading…</p>

  const analysed = scope.inScope - scope.pending.length
  const percent = progress ? Math.round((progress.positionsDone / progress.positionsTotal) * 100) : 0

  return (
    <div className="card stack sync-panel">
      <div className="panel-head">
        <span className="eyebrow accent">Step 2 · Engine analysis</span>
        <span className="chip">Stockfish</span>
      </div>
      <h2 className="sr-only">Engine analysis</h2>
      <div className="analysed-readout">
        <span className="readout-value">{scope.inScope ? Math.round((analysed / scope.inScope) * 100) : 0}%</span>
        <span className="meter meter-lg" aria-hidden="true">
          <span style={{ width: `${scope.inScope ? (analysed / scope.inScope) * 100 : 0}%` }} />
        </span>
      </div>
      <p>
        <strong>{analysed}</strong> of {scope.inScope} games analysed.
      </p>
      <p className="muted">
        Stockfish checks every move of your newest {perControl} games per time control, right here
        in the browser. Each game is saved as soon as it is done, so you can stop and carry on later.
      </p>

      {!running && scope.pending.length > 0 && (
        <>
          <label className="field">
            Depth
            <select value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
              {DEPTH_CHOICES.map((c) => (
                <option key={c.depth} value={c.depth}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => void run()}>
            Analyse {scope.pending.length} {scope.pending.length === 1 ? 'game' : 'games'}
          </button>
        </>
      )}

      {running && progress && (
        <div className="stack" aria-live="polite">
          <progress className="run-progress" value={progress.positionsDone} max={progress.positionsTotal} aria-label="Analysis progress">
            {percent}%
          </progress>
          <p className="small">
            Game {progress.gameIndex + 1} of {progress.gameTotal}
            {progress.game && ` (vs ${progress.game.oppName})`} · {percent}%
            {progress.etaMs !== null && ` · about ${formatDuration(progress.etaMs)} left`}
          </p>
          <button type="button" className="secondary" onClick={stop}>
            Stop
          </button>
        </div>
      )}

      {summary && <p>{summary}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {failures.length > 0 && (
        <ol className="log terminal" aria-label="Games that could not be analysed">
          {failures.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      )}
      <p className="muted small">
        Keep this screen open while it runs; on a phone, the browser may pause it when the screen
        locks.
      </p>
    </div>
  )
}
