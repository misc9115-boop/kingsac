import { Chess } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { whiteScore, type PositionEvaluator } from '../analysis/analyzeGame'
import { winPercent } from '../analysis/winPercent'
import type { Color } from '../data/types'

export type LineEngine = PositionEvaluator & { terminate(): void }

export interface LineEval {
  fen: string
  win: number | null // my winning chances, 0-100
  best: string | null // the engine's move here, UCI
  error?: string
}

const DEPTH = 14

// Asks the engine about a position of a line I am trying out. The engine
// starts on first use and stops when the page goes away; an answer for a
// position I have already left is dropped.
export function useLineEval(fen: string | null, myColor: Color, startEngine: () => Promise<LineEngine>): LineEval | null {
  const engine = useRef<Promise<LineEngine> | null>(null)
  const [result, setResult] = useState<LineEval | null>(null)

  useEffect(
    () => () => {
      void engine.current?.then((e) => e.terminate()).catch(() => undefined)
    },
    [],
  )

  useEffect(() => {
    if (!fen || new Chess(fen).isGameOver()) return
    let cancelled = false
    engine.current ??= startEngine()
    engine.current
      .then((e) => e.evaluate(fen, DEPTH))
      .then((evaluation) => {
        if (cancelled) return
        const white = winPercent(whiteScore(evaluation, fen))
        setResult({ fen, win: myColor === 'white' ? white : 100 - white, best: evaluation.bestMove })
      })
      .catch((e: unknown) => {
        engine.current = null
        if (!cancelled) setResult({ fen, win: null, best: null, error: e instanceof Error ? e.message : String(e) })
      })
    return () => {
      cancelled = true
    }
  }, [fen, myColor, startEngine])

  return result && result.fen === fen ? result : null
}
