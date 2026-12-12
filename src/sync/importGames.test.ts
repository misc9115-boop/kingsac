import { describe, expect, it, vi } from 'vitest'
import type { ChessComClient } from '../chesscom/client'
import type { ChessComGame } from '../chesscom/types'
import { chessComGame, memoryStore } from '../test/fakes'
import { importGames } from './importGames'

const base = 'https://api.chess.com/pub/player/testme/games'

// A fake chess.com with the given games per month ("YYYY/MM").
function fakeChessCom(months: Record<string, ChessComGame[]>) {
  const getMonth = vi.fn(async (url: string) => months[url.slice(base.length + 1)] ?? [])
  const client: ChessComClient = {
    listArchives: async () => Object.keys(months).sort().reverse().map((m) => `${base}/${m}`),
    getMonth,
  }
  return { client, getMonth }
}

function games(count: number, month: string, timeClass = 'blitz'): ChessComGame[] {
  return Array.from({ length: count }, (_, i) =>
    chessComGame({
      url: `https://www.chess.com/game/${month}/${timeClass}/${i}`,
      time_class: timeClass,
      endIso: `${month.replace('/', '-')}-${String(10 + (i % 15)).padStart(2, '0')}T12:00:00Z`,
    }),
  )
}

const now = new Date('2026-12-12T23:00:00Z')

describe('importGames', () => {
  it('walks back month by month until every time control has enough games', async () => {
    const { client, getMonth } = fakeChessCom({
      '2026/12': [...games(3, '2026/12'), ...games(2, '2026/12', 'rapid'), ...games(2, '2026/12', 'daily')],
      '2026/11': [...games(3, '2026/11'), ...games(2, '2026/11', 'rapid'), ...games(2, '2026/11', 'daily')],
      '2026/10': games(5, '2026/10'),
    })
    const store = memoryStore()
    const result = await importGames({ client, store, username: 'TestMe', perControl: 4, now })

    expect(result.reachedTarget).toBe(true)
    expect(getMonth).toHaveBeenCalledTimes(2) // October was never needed
    expect(result.added).toEqual({ blitz: 6, rapid: 4, daily: 4 })
    expect(await store.countGames('blitz')).toBe(6)
    // November is closed and done; December is still open, so not marked done.
    expect((await store.getSyncState()).doneMonths).toEqual(['2026/11'])
  })

  it('skips closed months already imported and adds only new games', async () => {
    const months = {
      '2026/12': games(2, '2026/12'),
      '2026/11': games(3, '2026/11'),
    }
    const store = memoryStore()
    await importGames({ client: fakeChessCom(months).client, store, username: 'TestMe', perControl: 100, now })

    months['2026/12'] = games(4, '2026/12') // two more games played this month
    const second = fakeChessCom(months)
    const result = await importGames({ client: second.client, store, username: 'TestMe', perControl: 100, now })

    expect(second.getMonth).toHaveBeenCalledTimes(1)
    expect(second.getMonth.mock.calls[0][0]).toBe(`${base}/2026/12`)
    expect(result.added.blitz).toBe(2)
    expect(await store.countGames('blitz')).toBe(7)
    expect(result.reachedTarget).toBe(false)
  })

  it('ignores bullet, variants and other players', async () => {
    const { client } = fakeChessCom({
      '2026/12': [
        ...games(1, '2026/12'),
        chessComGame({ url: 'b', time_class: 'bullet' }),
        chessComGame({ url: 'v', rules: 'chess960' }),
        chessComGame({ url: 'o', white: { username: 'x', result: 'win' }, black: { username: 'y', result: 'resigned' } }),
      ],
    })
    const store = memoryStore()
    await importGames({ client, store, username: 'TestMe', perControl: 10, now })
    expect((await store.listGames()).map((g) => g.url)).toEqual(['https://www.chess.com/game/2026/12/blitz/0'])
  })

  it('records the sync time', async () => {
    const store = memoryStore()
    await importGames({ client: fakeChessCom({}).client, store, username: 'TestMe', perControl: 10, now })
    expect((await store.getSyncState()).lastSyncedAt).not.toBeNull()
  })
})
