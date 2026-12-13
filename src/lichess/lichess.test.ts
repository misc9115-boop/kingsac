/// <reference types="node" />
import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createExplorer, ExplorerError, moveStats, type ExplorerResult } from './explorer'
import { challengeFor, disconnect, finishConnect, getToken, LichessAuthError, startConnect } from './oauth'

function json(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('Lichess sign-in', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('makes the S256 challenge as base64url SHA-256 without padding', async () => {
    for (const verifier of ['dBjftJeZ4CVP-mJ92K9Ri3qO6ry7k9Gsg5W5adXfiHk', 'a', '~~~???']) {
      expect(await challengeFor(verifier)).toBe(createHash('sha256').update(verifier).digest('base64url'))
    }
  })

  it('swaps the code for a token and stores it', async () => {
    const url = new URL(await startConnect())
    expect(url.origin + url.pathname).toBe('https://lichess.org/oauth')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/lichess-callback$/)
    const state = url.searchParams.get('state')!

    const fetch = vi.fn(async () => json(200, { access_token: 'tok', expires_in: 3600 }))
    const token = await finishConnect(new URLSearchParams({ code: 'abc', state }), { fetch })
    expect(token.accessToken).toBe('tok')
    const [endpoint, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(endpoint).toBe('https://lichess.org/api/token')
    const form = init.body as URLSearchParams
    expect(form.get('grant_type')).toBe('authorization_code')
    expect(form.get('code')).toBe('abc')
    expect(await challengeFor(form.get('code_verifier')!)).toBe(url.searchParams.get('code_challenge'))
    expect(getToken()?.accessToken).toBe('tok')
  })

  it('refuses a callback whose state does not match', async () => {
    await startConnect()
    const fetch = vi.fn()
    await expect(
      finishConnect(new URLSearchParams({ code: 'abc', state: 'forged' }), { fetch }),
    ).rejects.toBeInstanceOf(LichessAuthError)
    expect(fetch).not.toHaveBeenCalled()
    expect(getToken()).toBeNull()
  })

  it('explains a refused grant', async () => {
    await startConnect()
    await expect(finishConnect(new URLSearchParams({ error: 'access_denied' }))).rejects.toThrow(
      'Lichess access was not granted.',
    )
  })

  it('drops an expired token and revokes on disconnect', async () => {
    localStorage.setItem('kingsac.lichess.token', JSON.stringify({ accessToken: 'old', expiresAt: '2000-01-01T00:00:00Z' }))
    expect(getToken()).toBeNull()
    localStorage.setItem('kingsac.lichess.token', JSON.stringify({ accessToken: 'live', expiresAt: null }))
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    await disconnect(fetch)
    expect(fetch).toHaveBeenCalledWith('https://lichess.org/api/token', expect.objectContaining({ method: 'DELETE' }))
    expect(getToken()).toBeNull()
  })
})

const RESULT: ExplorerResult = {
  white: 60,
  draws: 10,
  black: 30,
  moves: [{ uci: 'e2e4', san: 'e4', white: 30, draws: 5, black: 15, averageRating: 1100 }],
}

describe('explorer client', () => {
  it('asks for beginner Blitz and Rapid games with the token and caches answers', async () => {
    const fetch = vi.fn(async () => json(200, RESULT))
    const explorer = createExplorer({ fetch, token: () => 'tok' })
    expect(await explorer.lookup('fen1')).toEqual(RESULT)
    await explorer.lookup('fen1')
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    const params = new URL(url).searchParams
    expect(params.get('speeds')).toBe('blitz,rapid')
    expect(params.get('ratings')).toBe('0,1000,1200')
    expect(params.get('fen')).toBe('fen1')
    expect(init.headers).toEqual({ Authorization: 'Bearer tok' })
  })

  it('sends one request at a time', async () => {
    let active = 0
    let most = 0
    const fetch = vi.fn(async () => {
      active++
      most = Math.max(most, active)
      await new Promise((r) => setTimeout(r, 5))
      active--
      return json(200, RESULT)
    })
    const explorer = createExplorer({ fetch, token: () => 'tok' })
    await Promise.all([explorer.lookup('a'), explorer.lookup('b'), explorer.lookup('c')])
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(most).toBe(1)
  })

  it('waits a minute after HTTP 429 and retries once', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json(429)).mockResolvedValueOnce(json(200, RESULT))
    const sleep = vi.fn(async () => undefined)
    const explorer = createExplorer({ fetch, sleep, token: () => 'tok' })
    expect(await explorer.lookup('fen')).toEqual(RESULT)
    expect(sleep).toHaveBeenCalledWith(60_000)

    fetch.mockResolvedValue(json(429))
    await expect(explorer.lookup('other')).rejects.toMatchObject({ kind: 'rate_limited' })
  })

  it('forgets the token on HTTP 401 and needs one to start', async () => {
    const onUnauthorized = vi.fn()
    const explorer = createExplorer({ fetch: vi.fn(async () => json(401)), token: () => 'tok', onUnauthorized })
    await expect(explorer.lookup('fen')).rejects.toMatchObject({ kind: 'not_connected' })
    expect(onUnauthorized).toHaveBeenCalled()

    const fetch = vi.fn()
    await expect(createExplorer({ fetch, token: () => null }).lookup('fen')).rejects.toBeInstanceOf(ExplorerError)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('works out how often a move is played and how it scores', () => {
    expect(moveStats(RESULT, RESULT.moves[0], true)).toEqual({ games: 50, share: 0.5, score: 0.65 })
    expect(moveStats(RESULT, RESULT.moves[0], false).score).toBeCloseTo(0.35)
  })
})
