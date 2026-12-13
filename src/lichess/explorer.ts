import { forgetToken, getToken } from './oauth'

// The Lichess opening explorer (explorer.lichess.org), which needs a signed-in
// token. Lichess asks for one request at a time and a one-minute wait after
// HTTP 429; this client does both and caches answers for the session.

export const EXPLORER = 'https://explorer.lichess.org/lichess'

export interface ExplorerMove {
  uci: string
  san: string
  white: number
  draws: number
  black: number
  averageRating: number
}

export interface ExplorerResult {
  white: number
  draws: number
  black: number
  moves: ExplorerMove[]
}

export class ExplorerError extends Error {
  kind: 'not_connected' | 'rate_limited' | 'http'
  constructor(kind: ExplorerError['kind'], message: string) {
    super(message)
    this.kind = kind
  }
}

// Lichess rating groups (0 means 0-999, 1000 means 1000-1199, ...).
export const BEGINNER_RATINGS = [0, 1000, 1200]

export function createExplorer({
  fetch: doFetch = (...args: Parameters<typeof fetch>) => fetch(...args),
  sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  token = () => getToken()?.accessToken ?? null,
  onUnauthorized = () => forgetToken(),
}: {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  token?: () => string | null
  onUnauthorized?: () => void
} = {}) {
  const cache = new Map<string, ExplorerResult>()
  let queue: Promise<unknown> = Promise.resolve()

  async function request(url: string, accessToken: string, retried = false): Promise<ExplorerResult> {
    const response = await doFetch(url, { headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => {
      throw new ExplorerError('http', 'Could not reach the Lichess explorer. Check the connection and try again.')
    })
    if (response.status === 429) {
      if (retried) throw new ExplorerError('rate_limited', 'The Lichess explorer is busy; try again in a minute.')
      await sleep(60_000)
      return request(url, accessToken, true)
    }
    if (response.status === 401) {
      onUnauthorized()
      throw new ExplorerError('not_connected', 'Lichess sign-in has expired. Connect Lichess again.')
    }
    if (!response.ok) throw new ExplorerError('http', `The Lichess explorer answered HTTP ${response.status}.`)
    const body = (await response.json()) as ExplorerResult
    return { white: body.white, draws: body.draws, black: body.black, moves: body.moves }
  }

  return {
    // Statistics for a position from rated Lichess Blitz and Rapid games.
    lookup(fen: string, ratings: number[] = BEGINNER_RATINGS): Promise<ExplorerResult> {
      const accessToken = token()
      if (!accessToken) return Promise.reject(new ExplorerError('not_connected', 'Connect Lichess to use the explorer.'))
      const params = new URLSearchParams({
        variant: 'standard',
        fen,
        speeds: 'blitz,rapid',
        ratings: ratings.join(','),
        moves: '12',
        topGames: '0',
        recentGames: '0',
      })
      const url = `${EXPLORER}?${params}`
      const hit = cache.get(url)
      if (hit) return Promise.resolve(hit)
      const run = queue.then(() => request(url, accessToken))
      queue = run.catch(() => undefined)
      return run.then((result) => {
        cache.set(url, result)
        return result
      })
    },
  }
}

export type Explorer = ReturnType<typeof createExplorer>

// Share of games a move is played in, and how it scores for the side playing it.
export function moveStats(result: ExplorerResult, move: ExplorerMove, whiteToMove: boolean) {
  const total = result.white + result.draws + result.black
  const games = move.white + move.draws + move.black
  const wins = whiteToMove ? move.white : move.black
  return {
    games,
    share: total > 0 ? games / total : 0,
    score: games > 0 ? (wins + move.draws / 2) / games : null,
  }
}
