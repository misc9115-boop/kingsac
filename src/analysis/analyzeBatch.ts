import type { DataStore } from '../data/store'
import { ANALYSIS_VERSION, TIME_CLASSES, type GameRecord } from '../data/types'
import { EngineError } from '../engine/uci'
import { loadBook, type Book } from '../openings/book'
import { analyzeGame, type PositionEvaluator } from './analyzeGame'

// Search depth per position. Timed on 283 positions from my own games with
// Stockfish 19 Lite in Node on a 4-core cloud machine (December 2026):
// depth 10: 7.5 ms, 12: 18 ms, 14: 82 ms, 16: 358 ms per position.
// A phone is slower, so the default is 12.
export const DEPTH_CHOICES = [
  { depth: 10, label: 'Quick (depth 10)' },
  { depth: 12, label: 'Normal (depth 12)' },
  { depth: 14, label: 'Deep (depth 14, about 4x slower)' },
] as const
export const DEFAULT_DEPTH = 12

// The games the coach looks at: the newest `perControl` of each time class.
// Returns those not analysed yet (or analysed by an older version of this
// code), newest first, and how many there are in all.
export async function gamesToAnalyze(
  store: DataStore,
  perControl: number,
): Promise<{ pending: GameRecord[]; inScope: number }> {
  const lists = await Promise.all(
    TIME_CLASSES.map((timeClass) => store.listGames({ timeClass, limit: perControl })),
  )
  const all = lists.flat()
  const pending = all
    .filter((g) => !g.analyzedAt || (g.analysisVersion ?? 1) < ANALYSIS_VERSION)
    .sort((a, b) => b.endTime.localeCompare(a.endTime))
  return { pending, inScope: all.length }
}

export type BatchEvent =
  | { type: 'game'; index: number; total: number; game: GameRecord }
  | { type: 'progress'; positionsDone: number; positionsTotal: number; etaMs: number | null }
  | { type: 'failed'; game: GameRecord; message: string }

export interface BatchResult {
  analyzed: number
  failed: number
  stopped: boolean
}

export interface BatchOptions {
  store: DataStore
  engine: PositionEvaluator
  games: GameRecord[]
  depth: number
  signal?: AbortSignal
  onEvent?: (event: BatchEvent) => void
  now?: () => number
  book?: Book | null // defaults to the bundled openings dataset
}

// Analyses games one by one, saving each as soon as it is done, so stopping
// (or closing the tab) loses at most the game in progress.
export async function analyzeBatch({
  store,
  engine,
  games,
  depth,
  signal,
  onEvent,
  now = () => Date.now(),
  book,
}: BatchOptions): Promise<BatchResult> {
  const openings = book === undefined ? await loadBook() : book
  const positionsTotal = games.reduce((sum, g) => sum + g.moveCount + 1, 0)
  let positionsDone = 0
  let analyzed = 0
  let failed = 0
  const started = now()

  for (const [index, game] of games.entries()) {
    if (signal?.aborted) return { analyzed, failed, stopped: true }
    onEvent?.({ type: 'game', index, total: games.length, game })
    const before = positionsDone
    try {
      const result = await analyzeGame(game, engine, {
        depth,
        signal,
        book: openings,
        onPosition: (done) => {
          positionsDone = before + done
          const elapsed = now() - started
          const etaMs =
            positionsDone > 0
              ? (elapsed / positionsDone) * Math.max(0, positionsTotal - positionsDone)
              : null
          onEvent?.({ type: 'progress', positionsDone, positionsTotal, etaMs })
        },
      })
      await store.saveAnalysis(result.analysis, result.moves)
      analyzed++
    } catch (error) {
      if (signal?.aborted) return { analyzed, failed, stopped: true }
      // A broken game should not stop the rest; an engine crash will fail
      // every following game too, so stop then.
      if (error instanceof EngineError) throw error
      failed++
      const message = error instanceof Error ? error.message : String(error)
      onEvent?.({ type: 'failed', game, message })
    }
    positionsDone = before + game.moveCount + 1
  }
  return { analyzed, failed, stopped: false }
}
