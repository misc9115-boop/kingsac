import { Chess } from 'chess.js'
import type { PositionEvaluator } from '../analysis/analyzeGame'
import type { Evaluation } from '../engine/uci'

// An engine that answers from a table keyed by FEN, and otherwise says
// "level position, first legal move is best". Records what it was asked.
export function fakeEngine(table: Record<string, Partial<Evaluation>> = {}) {
  const asked: string[] = []
  const engine: PositionEvaluator & { asked: string[]; terminated: boolean; terminate(): void } = {
    name: 'Fake Stockfish',
    asked,
    terminated: false,
    async newGame() {},
    async evaluate(fen, depth) {
      asked.push(fen)
      const known = table[fen]
      const moves = new Chess(fen).moves({ verbose: true })
      const first = moves[0] ? moves[0].lan : null
      return {
        score: known?.score ?? { cp: 0, mate: null },
        bestMove: known && 'bestMove' in known ? (known.bestMove ?? null) : first,
        pv: known?.pv ?? (first ? [first] : []),
        depth,
      }
    },
    terminate() {
      engine.terminated = true
    },
  }
  return engine
}
