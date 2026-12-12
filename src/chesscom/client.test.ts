import { describe, expect, it, vi } from 'vitest'
import { archiveMonth, ChessComError, createChessComClient } from './client'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('chess.com client', () => {
  it('lists archives newest first, lower-casing the username', async () => {
    const fetch = vi.fn(async () =>
      json({
        archives: [
          'https://api.chess.com/pub/player/joe/games/2022/12',
          'https://api.chess.com/pub/player/joe/games/2026/12',
          'https://api.chess.com/pub/player/joe/games/2026/02',
        ],
      }),
    )
    const client = createChessComClient({ fetch, sleep: async () => {} })
    const archives = await client.listArchives('JoeBKF')
    expect(fetch.mock.calls[0]).toEqual([
      'https://api.chess.com/pub/player/joebkf/games/archives',
      { cache: 'no-cache' },
    ])
    expect(archives.map(archiveMonth)).toEqual(['2026/12', '2026/02', '2022/12'])
  })

  it('reports an unknown username', async () => {
    const client = createChessComClient({ fetch: async () => json({}, 404), sleep: async () => {} })
    await expect(client.listArchives('nobody')).rejects.toMatchObject({ kind: 'not_found' })
  })

  it('waits and retries when chess.com says to slow down', async () => {
    const responses = [new Response('Blocked: Archive crawl was too heavy', { status: 403 }), json({ games: [] })]
    const sleep = vi.fn(async () => {})
    const onWait = vi.fn()
    const client = createChessComClient({
      fetch: async () => responses.shift()!,
      sleep,
      retryDelaysMs: [30_000, 60_000],
      onWait,
    })
    await expect(client.getMonth('https://api.chess.com/pub/player/joe/games/2026/12')).resolves.toEqual([])
    expect(sleep).toHaveBeenCalledWith(30_000)
    expect(onWait).toHaveBeenCalledOnce()
  })

  it('gives up once the retries are used up', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 429 }))
    const client = createChessComClient({ fetch, sleep: async () => {}, retryDelaysMs: [1, 2] })
    const error = await client.getMonth('https://api.chess.com/pub/player/joe/games/2026/12').catch((e) => e)
    expect(error).toBeInstanceOf(ChessComError)
    expect(error.kind).toBe('rate_limited')
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('retries a dropped request, which is how a block looks in a browser', async () => {
    const responses: (Response | Error)[] = [new TypeError('Failed to fetch'), json({ games: [] })]
    const client = createChessComClient({
      fetch: async () => {
        const next = responses.shift()!
        if (next instanceof Error) throw next
        return next
      },
      sleep: async () => {},
    })
    await expect(client.getMonth('https://api.chess.com/pub/player/joe/games/2026/12')).resolves.toEqual([])
  })

  it('spaces requests out', async () => {
    const sleep = vi.fn(async () => {})
    const client = createChessComClient({ fetch: async () => json({ games: [] }), sleep, minGapMs: 1500 })
    await client.getMonth('https://api.chess.com/pub/player/joe/games/2026/12')
    await client.getMonth('https://api.chess.com/pub/player/joe/games/2026/11')
    expect(sleep).toHaveBeenCalledTimes(1)
    const firstCall = sleep.mock.calls[0] as unknown as [number]
    expect(firstCall[0]).toBeGreaterThan(1000)
  })

  it('reports a network failure after retrying', async () => {
    const client = createChessComClient({
      fetch: async () => {
        throw new TypeError('Failed to fetch')
      },
      sleep: async () => {},
      retryDelaysMs: [1],
    })
    await expect(client.listArchives('joe')).rejects.toMatchObject({ kind: 'network' })
  })
})
