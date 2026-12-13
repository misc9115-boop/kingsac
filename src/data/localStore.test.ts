import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createLocalStore, LocalDb } from './localStore'
import { newItem, review } from '../practice/schedule'

let counter = 0
const freshStore = () => createLocalStore(new LocalDb(`kingsac-test-${counter++}`))

describe('local store', () => {
  it('has no settings until they are saved', async () => {
    expect(await freshStore().getSettings()).toBeNull()
  })

  it('saves and reads back settings', async () => {
    const store = freshStore()
    await store.saveSettings({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
    expect(await store.getSettings()).toEqual({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
  })

  it('overwrites earlier settings', async () => {
    const store = freshStore()
    await store.saveSettings({ chesscomUsername: 'old', gamesPerControl: 10 })
    await store.saveSettings({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
    expect(await store.getSettings()).toEqual({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
  })

  it('keeps data across a reopened database', async () => {
    const name = `kingsac-test-${counter++}`
    await createLocalStore(new LocalDb(name)).saveSettings({ chesscomUsername: 'joebkf', gamesPerControl: 50 })
    expect(await createLocalStore(new LocalDb(name)).getSettings()).toEqual({
      chesscomUsername: 'joebkf',
      gamesPerControl: 50,
    })
  })
})

describe('local store: games', () => {
  const game = (url: string, timeClass: 'blitz' | 'rapid' | 'daily', endTime: string) => ({
    url,
    timeClass,
    timeControl: '180',
    endTime,
    rated: true,
    myColor: 'white' as const,
    myRating: 500,
    oppName: 'rival',
    oppRating: 510,
    result: 'win' as const,
    termination: 'resigned',
    eco: 'C50',
    openingName: 'Italian Game',
    pgn: '1. e4 e5',
    moveCount: 2,
    analyzedAt: null,
  })

  it('adds only games it does not have yet', async () => {
    const store = freshStore()
    expect(await store.addGames([game('a', 'blitz', '2026-12-01T00:00:00.000Z')])).toBe(1)
    expect(
      await store.addGames([
        game('a', 'blitz', '2026-12-01T00:00:00.000Z'),
        game('b', 'rapid', '2026-12-02T00:00:00.000Z'),
      ]),
    ).toBe(1)
    expect(await store.countGames('blitz')).toBe(1)
    expect(await store.countGames('rapid')).toBe(1)
  })

  it('lists newest first, filters by time control and pages', async () => {
    const store = freshStore()
    await store.addGames([
      game('old', 'blitz', '2026-10-01T00:00:00.000Z'),
      game('new', 'blitz', '2026-12-01T00:00:00.000Z'),
      game('mid', 'daily', '2026-11-01T00:00:00.000Z'),
    ])
    expect((await store.listGames()).map((g) => g.url)).toEqual(['new', 'mid', 'old'])
    expect((await store.listGames({ timeClass: 'blitz' })).map((g) => g.url)).toEqual(['new', 'old'])
    expect((await store.listGames({ limit: 1, offset: 1 })).map((g) => g.url)).toEqual(['mid'])
  })

  it('counts games since a date', async () => {
    const store = freshStore()
    await store.addGames([
      game('old', 'blitz', '2026-10-01T00:00:00.000Z'),
      game('new', 'blitz', '2026-12-01T00:00:00.000Z'),
    ])
    expect(await store.countGames('blitz', '2026-11-01T00:00:00.000Z')).toBe(1)
  })

  it('stores sync state', async () => {
    const store = freshStore()
    expect(await store.getSyncState()).toEqual({ doneMonths: [], lastSyncedAt: null })
    await store.saveSyncState({ doneMonths: ['2026/11'], lastSyncedAt: '2026-12-12T00:00:00.000Z' })
    expect(await store.getSyncState()).toEqual({
      doneMonths: ['2026/11'],
      lastSyncedAt: '2026-12-12T00:00:00.000Z',
    })
  })
})

describe('local store: analysis', () => {
  const baseGame = {
    timeClass: 'blitz' as const,
    timeControl: '180',
    endTime: '2026-12-12T00:00:00.000Z',
    rated: true,
    myColor: 'white' as const,
    myRating: 500,
    oppName: 'rival',
    oppRating: 510,
    result: 'win' as const,
    termination: 'checkmated',
    eco: null,
    openingName: null,
    pgn: '1. e4 *',
    moveCount: 1,
    analyzedAt: null,
  }
  const move = (gameUrl: string, ply: number, label: 'good' | 'blunder') => ({
    gameUrl,
    ply,
    san: 'e4',
    uci: 'e2e4',
    fenBefore: 'start',
    evalBefore: { cp: 20, mate: null },
    evalAfter: { cp: 20, mate: null },
    bestMove: 'e2e4',
    bestLine: ['e4'],
    winBefore: 52,
    winAfter: 52,
    cost: 0,
    label,
    phase: 'opening' as const,
    clockLeftMs: null,
    timeSpentMs: null,
  })
  const analysis = (gameUrl: string, accuracy: number) => ({
    gameUrl,
    engine: 'Stockfish 19 Lite WASM',
    depth: 12,
    analyzedAt: '2026-12-13T00:00:00.000Z',
    evals: [{ cp: 20, mate: null }],
    accuracy,
  })

  it('saves an analysis and marks the game analysed', async () => {
    const store = freshStore()
    await store.addGames([{ ...baseGame, url: 'g1' }])
    await store.saveAnalysis(analysis('g1', 88), [move('g1', 3, 'blunder'), move('g1', 1, 'good')])
    const saved = await store.getAnalysis('g1')
    expect(saved?.analysis.accuracy).toBe(88)
    expect(saved?.moves.map((m) => m.ply)).toEqual([1, 3])
    const [game] = await store.listGames()
    expect(game.analyzedAt).toBe('2026-12-13T00:00:00.000Z')
    expect(game.accuracy).toBe(88)
  })

  it('replaces an earlier analysis of the same game', async () => {
    const store = freshStore()
    await store.addGames([{ ...baseGame, url: 'g1' }])
    await store.saveAnalysis(analysis('g1', 50), [move('g1', 1, 'blunder'), move('g1', 3, 'blunder')])
    await store.saveAnalysis(analysis('g1', 90), [move('g1', 1, 'good')])
    const saved = await store.getAnalysis('g1')
    expect(saved?.moves).toHaveLength(1)
    expect(saved?.analysis.accuracy).toBe(90)
  })

  it('lists moves across games, optionally by label', async () => {
    const store = freshStore()
    await store.addGames([{ ...baseGame, url: 'g1' }, { ...baseGame, url: 'g2' }])
    await store.saveAnalysis(analysis('g1', 80), [move('g1', 1, 'good'), move('g1', 3, 'blunder')])
    await store.saveAnalysis(analysis('g2', 80), [move('g2', 1, 'blunder')])
    expect(await store.listMoves()).toHaveLength(3)
    const blunders = await store.listMoves({ labels: ['blunder'] })
    expect(blunders.map((m) => `${m.gameUrl}:${m.ply}`).sort()).toEqual(['g1:3', 'g2:1'])
  })

  it('has no analysis for a game not analysed', async () => {
    expect(await freshStore().getAnalysis('nope')).toBeNull()
  })
})

describe('local store: practice', () => {
  it('saves, updates and deletes practice items and keeps the repertoire', async () => {
    const store = createLocalStore(new LocalDb(`practice-${Math.random()}`))
    const now = new Date('2026-12-13T12:00:00Z')
    const item = newItem({ key: 'mine:g1#6', kind: 'mine' }, now)
    await store.savePracticeItems([item, newItem({ key: 'lichess:x', kind: 'lichess' }, now)])
    await store.savePracticeItems([review(item, true, now)])
    const items = await store.listPracticeItems()
    expect(items).toHaveLength(2)
    expect(items.find((i) => i.key === 'mine:g1#6')?.box).toBe(1)
    await store.deletePracticeItems(['lichess:x'])
    expect((await store.listPracticeItems()).map((i) => i.key)).toEqual(['mine:g1#6'])

    expect(await store.getRepertoire()).toEqual({})
    const repertoire = { white: [{ name: 'Italian Game', eco: 'C50', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4' }] }
    await store.saveRepertoire(repertoire)
    expect(await store.getRepertoire()).toEqual(repertoire)
  })
})
