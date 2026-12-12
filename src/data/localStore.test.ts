import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createLocalStore, LocalDb } from './localStore'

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
