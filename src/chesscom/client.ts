import type { ArchivesResponse, ChessComGame, MonthResponse } from './types'

const API = 'https://api.chess.com/pub'

export type ChessComErrorKind = 'not_found' | 'rate_limited' | 'network' | 'http'

export class ChessComError extends Error {
  readonly kind: ChessComErrorKind
  constructor(kind: ChessComErrorKind, message: string) {
    super(message)
    this.kind = kind
    this.name = 'ChessComError'
  }
}

export interface ChessComClient {
  // Monthly archive URLs, newest first.
  listArchives(username: string): Promise<string[]>
  getMonth(archiveUrl: string, opts?: { revalidate?: boolean }): Promise<ChessComGame[]>
}

export interface ClientOptions {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  // chess.com blocks "heavy" archive crawls (HTTP 403 or 429). Requests are
  // made one at a time with at least this gap between them.
  minGapMs?: number
  // Waits before each retry after a refusal or a dropped request. chess.com's
  // block page carries no CORS headers, so in a browser a block looks like a
  // network failure: both are retried the same way.
  retryDelaysMs?: number[]
  onWait?: (ms: number, reason: string) => void
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function archiveMonth(archiveUrl: string): string {
  // ".../games/2026/12" -> "2026/12"
  const match = archiveUrl.match(/(\d{4})\/(\d{2})\/?$/)
  if (!match) throw new Error(`Unexpected archive URL: ${archiveUrl}`)
  return `${match[1]}/${match[2]}`
}

export function createChessComClient(options: ClientOptions = {}): ChessComClient {
  const doFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const sleep = options.sleep ?? defaultSleep
  const minGapMs = options.minGapMs ?? 3000
  const retryDelaysMs = options.retryDelaysMs ?? [30_000, 60_000]
  let lastRequestAt = -Infinity

  // One request, spaced out from the last. Returns null if it never arrived.
  async function paced(url: string, init: RequestInit): Promise<Response | null> {
    const wait = lastRequestAt + minGapMs - Date.now()
    if (wait > 0) await sleep(wait)
    lastRequestAt = Date.now()
    try {
      return await doFetch(url, init)
    } catch {
      return null
    }
  }

  async function getJson<T>(url: string, init: RequestInit): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const response = await paced(url, init)
      if (response?.ok) return (await response.json()) as T
      if (response?.status === 404) {
        throw new ChessComError('not_found', 'chess.com has no player with that username.')
      }
      const limited = response !== null && (response.status === 429 || response.status === 403)
      if (response !== null && !limited) {
        throw new ChessComError('http', `chess.com answered with HTTP ${response.status}.`)
      }
      if (attempt < retryDelaysMs.length) {
        const delay = retryDelaysMs[attempt]
        options.onWait?.(
          delay,
          limited ? 'chess.com asked us to slow down' : 'chess.com did not answer (it may be limiting requests)',
        )
        await sleep(delay)
        continue
      }
      throw limited
        ? new ChessComError(
            'rate_limited',
            'chess.com is limiting requests right now. Games imported so far are kept; try again in a few minutes.',
          )
        : new ChessComError(
            'network',
            'Could not get data from chess.com: you may be offline, or it is limiting requests. Games imported so far are kept; try again in a few minutes.',
          )
    }
  }

  return {
    async listArchives(username) {
      const url = `${API}/player/${encodeURIComponent(username.toLowerCase())}/games/archives`
      // no-cache: use the browser cache only after checking with chess.com
      // (an If-None-Match request), so new months appear straight away.
      const data = await getJson<ArchivesResponse>(url, { cache: 'no-cache' })
      return [...data.archives].sort((a, b) => archiveMonth(b).localeCompare(archiveMonth(a)))
    },

    async getMonth(archiveUrl, opts = {}) {
      const data = await getJson<MonthResponse>(archiveUrl, {
        cache: opts.revalidate ? 'no-cache' : 'default',
      })
      return data.games
    },
  }
}
