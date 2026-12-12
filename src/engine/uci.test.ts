import { describe, expect, it } from 'vitest'
import { EngineError, parseInfo, UciEngine, type EngineTransport } from './uci'

// A transport that answers commands from a script, asynchronously like a
// Web Worker does.
function scriptedTransport(answer: (command: string) => string[]) {
  let lineListener: (line: string) => void = () => {}
  let errorListener: (error: Error) => void = () => {}
  const sent: string[] = []
  const transport: EngineTransport & { sent: string[]; crash(message: string): void } = {
    sent,
    post(command) {
      sent.push(command)
      const lines = answer(command)
      setTimeout(() => lines.forEach((l) => lineListener(l)), 0)
    },
    onLine: (l) => (lineListener = l),
    onError: (l) => (errorListener = l),
    terminate() {},
    crash: (message) => errorListener(new Error(message)),
  }
  return transport
}

function basicAnswers(command: string): string[] {
  if (command === 'uci') return ['id name Stockfish Test', 'uciok']
  if (command === 'isready') return ['readyok']
  if (command.startsWith('go')) {
    return [
      'info depth 1 seldepth 1 multipv 1 score cp 20 nodes 20 pv e2e4',
      'info depth 2 seldepth 2 multipv 1 score cp 35 upperbound nodes 40 pv d2d4',
      'info depth 2 seldepth 3 multipv 1 score cp 31 nodes 80 nps 1000 pv e2e4 e7e5 g1f3',
      'bestmove e2e4 ponder e7e5',
    ]
  }
  return []
}

describe('parseInfo', () => {
  it('reads depth, score and principal variation', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 1 score cp -45 nodes 1 pv d7d5 c2c4')).toEqual({
      depth: 12,
      score: { cp: -45, mate: null },
      bound: false,
      pv: ['d7d5', 'c2c4'],
      multipv: 1,
    })
  })

  it('reads mate scores and bounds', () => {
    const info = parseInfo('info depth 5 score mate -3 lowerbound pv a1a2')
    expect(info?.score).toEqual({ cp: null, mate: -3 })
    expect(info?.bound).toBe(true)
  })

  it('ignores info lines without a score', () => {
    expect(parseInfo('info string NNUE evaluation using nn-xyz.nnue')).toBeNull()
    expect(parseInfo('bestmove e2e4')).toBeNull()
  })
})

describe('UciEngine', () => {
  it('starts up and reads the engine name', async () => {
    const transport = scriptedTransport(basicAnswers)
    const engine = new UciEngine(transport)
    await engine.init()
    expect(engine.name).toBe('Stockfish Test')
    expect(transport.sent).toEqual(['uci', 'isready'])
  })

  it('returns the deepest exact score and the best move', async () => {
    const engine = new UciEngine(scriptedTransport(basicAnswers))
    await engine.init()
    const result = await engine.evaluate('startfen', 2)
    expect(result).toEqual({
      score: { cp: 31, mate: null },
      bestMove: 'e2e4',
      pv: ['e2e4', 'e7e5', 'g1f3'],
      depth: 2,
    })
  })

  it('reports no best move in a finished position', async () => {
    const engine = new UciEngine(
      scriptedTransport((c) =>
        c.startsWith('go') ? ['info depth 0 score mate 0', 'bestmove (none)'] : basicAnswers(c),
      ),
    )
    await engine.init()
    const result = await engine.evaluate('matedfen', 12)
    expect(result.bestMove).toBeNull()
    expect(result.score).toEqual({ cp: null, mate: 0 })
  })

  it('runs searches one at a time, in order', async () => {
    const transport = scriptedTransport(basicAnswers)
    const engine = new UciEngine(transport)
    await engine.init()
    await Promise.all([engine.evaluate('fen1', 3), engine.evaluate('fen2', 3)])
    expect(transport.sent.slice(2)).toEqual([
      'position fen fen1',
      'go depth 3',
      'position fen fen2',
      'go depth 3',
    ])
  })

  it('fails pending and later work when the engine crashes', async () => {
    const transport = scriptedTransport((c) => (c.startsWith('go') ? [] : basicAnswers(c)))
    const engine = new UciEngine(transport)
    await engine.init()
    const pending = engine.evaluate('fen', 10)
    await new Promise((r) => setTimeout(r, 5))
    transport.crash('wasm failed')
    await expect(pending).rejects.toBeInstanceOf(EngineError)
    await expect(engine.evaluate('fen', 10)).rejects.toThrow('wasm failed')
  })
})
