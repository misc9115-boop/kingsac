// @vitest-environment node
/// <reference types="node" />
// Runs the real Stockfish 19 Lite build (the one the app ships) under Node.
import { createRequire } from 'node:module'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { UciEngine, type EngineTransport } from './uci'

interface NodeStockfish {
  processCommand(command: string): void
  listener?: (line: string) => void
  terminate(): void
}

function nodeTransport(): EngineTransport {
  const require = createRequire(import.meta.url)
  const load = require('stockfish') as (flavour: string) => NodeStockfish
  const engine = load('lite-single')
  return {
    // The engine is not re-entrant: never send a command from inside its
    // output callback.
    post: (command) => setImmediate(() => engine.processCommand(command)),
    onLine: (listener) => {
      engine.listener = listener
    },
    onError: () => {},
    terminate: () => engine.terminate(),
  }
}

describe('Stockfish 19 Lite', () => {
  let engine: UciEngine

  beforeAll(async () => {
    engine = new UciEngine(nodeTransport())
    await engine.init()
  })

  afterAll(() => engine.terminate())

  it('names itself', () => {
    expect(engine.name).toMatch(/^Stockfish 19/)
  })

  it('finds mate in one', async () => {
    // Scholar's mate: Qxf7#.
    const result = await engine.evaluate(
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      10,
    )
    expect(result.bestMove).toBe('h5f7')
    expect(result.score).toEqual({ cp: null, mate: 1 })
  })

  it('scores a checkmated position as mate 0 with no move', async () => {
    const result = await engine.evaluate(
      'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4',
      10,
    )
    expect(result.bestMove).toBeNull()
    expect(result.score).toEqual({ cp: null, mate: 0 })
  })

  it('scores stalemate as 0', async () => {
    const result = await engine.evaluate('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 10)
    expect(result.bestMove).toBeNull()
    expect(result.score).toEqual({ cp: 0, mate: null })
  })
})
