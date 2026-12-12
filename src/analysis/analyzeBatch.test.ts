import { describe, expect, it } from 'vitest'
import { toGameRecord } from '../chesscom/convert'
import type { DataStore } from '../data/store'
import type { GameRecord, TimeClass } from '../data/types'
import { EngineError } from '../engine/uci'
import { chessComGame, memoryStore } from '../test/fakes'
import { fakeEngine } from '../test/fakeEngine'
import { analyzeBatch, gamesToAnalyze, type BatchEvent } from './analyzeBatch'

function game(url: string, endIso: string, timeClass: TimeClass = 'blitz'): GameRecord {
  const result = toGameRecord(chessComGame({ url, endIso, time_class: timeClass }), 'TestMe')
  if (!result.ok) throw new Error(result.reason)
  return result.game
}

async function storeWith(games: GameRecord[]): Promise<DataStore> {
  const store = memoryStore()
  await store.addGames(games)
  return store
}

describe('gamesToAnalyze', () => {
  it('takes the newest N per time control that are not analysed yet', async () => {
    const store = await storeWith([
      game('b1', '2026-12-01T00:00:00Z'),
      game('b2', '2026-12-02T00:00:00Z'),
      game('b3', '2026-12-03T00:00:00Z'),
      game('d1', '2026-11-01T00:00:00Z', 'daily'),
    ])
    const { pending, inScope } = await gamesToAnalyze(store, 2)
    expect(inScope).toBe(3)
    expect(pending.map((g) => g.url)).toEqual(['b3', 'b2', 'd1'])
  })
})

describe('analyzeBatch', () => {
  it('analyses and saves each game, reporting progress', async () => {
    const games = [game('g1', '2026-12-02T00:00:00Z'), game('g2', '2026-12-01T00:00:00Z')]
    const store = await storeWith(games)
    const events: BatchEvent[] = []
    let clock = 0
    const result = await analyzeBatch({
      store,
      engine: fakeEngine(),
      games,
      depth: 10,
      onEvent: (e) => events.push(e),
      now: () => (clock += 10),
    })
    expect(result).toEqual({ analyzed: 2, failed: 0, stopped: false })
    expect((await gamesToAnalyze(store, 100)).pending).toEqual([])
    const saved = await store.getAnalysis('g1')
    expect(saved?.moves.map((m) => m.san)).toEqual(['e4', 'Bc4', 'Qh5', 'Qxf7#'])
    expect(saved?.analysis.depth).toBe(10)

    const last = events.filter((e) => e.type === 'progress').at(-1)
    expect(last).toMatchObject({ positionsDone: 16, positionsTotal: 16, etaMs: 0 })
    expect(events.filter((e) => e.type === 'game')).toHaveLength(2)
  })

  it('skips a game it cannot read and carries on', async () => {
    const broken = { ...game('bad', '2026-12-02T00:00:00Z'), pgn: '1. e4 e5 2. Ke3 Ke6' }
    const good = game('good', '2026-12-01T00:00:00Z')
    const store = await storeWith([broken, good])
    const events: BatchEvent[] = []
    const result = await analyzeBatch({
      store,
      engine: fakeEngine(),
      games: [broken, good],
      depth: 10,
      onEvent: (e) => events.push(e),
    })
    expect(result).toEqual({ analyzed: 1, failed: 1, stopped: false })
    expect(events.find((e) => e.type === 'failed')).toMatchObject({ game: { url: 'bad' } })
  })

  it('stops between games when aborted', async () => {
    const games = [game('g1', '2026-12-02T00:00:00Z'), game('g2', '2026-12-01T00:00:00Z')]
    const store = await storeWith(games)
    const controller = new AbortController()
    const result = await analyzeBatch({
      store,
      engine: fakeEngine(),
      games,
      depth: 10,
      signal: controller.signal,
      onEvent: (e) => {
        if (e.type === 'game' && e.index === 1) controller.abort()
      },
    })
    expect(result).toEqual({ analyzed: 1, failed: 0, stopped: true })
  })

  it('gives up when the engine itself fails', async () => {
    const games = [game('g1', '2026-12-02T00:00:00Z')]
    const engine = fakeEngine()
    engine.evaluate = () => Promise.reject(new EngineError('The chess engine failed to load.'))
    await expect(
      analyzeBatch({ store: await storeWith(games), engine, games, depth: 10 }),
    ).rejects.toThrow('failed to load')
  })
})
