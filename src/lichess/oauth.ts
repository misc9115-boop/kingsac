// "Connect Lichess": OAuth 2 authorization code flow with PKCE, as Lichess
// documents it (lichess-org/api, checked December 2026): no app
// registration, any unique client_id, S256 challenge only, tokens last about
// a year, no refresh tokens. The token stays in this browser only.

export const LICHESS = 'https://lichess.org'
export const CLIENT_ID = 'kingsac-chess-coach'
const TOKEN_KEY = 'kingsac.lichess.token'
const PENDING_KEY = 'kingsac.lichess.pending'

export interface StoredToken {
  accessToken: string
  expiresAt: string | null
}

export function callbackUrl(origin = window.location.origin): string {
  return `${origin}${import.meta.env.BASE_URL}lichess-callback`
}

function base64url(bytes: Uint8Array): string {
  let text = ''
  for (const b of bytes) text += String.fromCharCode(b)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomString(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return base64url(bytes)
}

export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64url(new Uint8Array(digest))
}

// Builds the Lichess sign-in URL and remembers the verifier for the callback.
export async function startConnect(storage: Storage = sessionStorage): Promise<string> {
  const verifier = randomString()
  const state = randomString()
  storage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }))
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: callbackUrl(),
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
    state,
  })
  return `${LICHESS}/oauth?${params}`
}

export class LichessAuthError extends Error {}

// Finishes the flow on the callback page: checks state, swaps the code for a
// token and stores it.
export async function finishConnect(
  query: URLSearchParams,
  {
    fetch: doFetch = fetch,
    session = sessionStorage,
    local = localStorage,
  }: { fetch?: typeof fetch; session?: Storage; local?: Storage } = {},
): Promise<StoredToken> {
  const pending = session.getItem(PENDING_KEY)
  session.removeItem(PENDING_KEY)
  if (query.get('error')) {
    throw new LichessAuthError(
      query.get('error') === 'access_denied'
        ? 'Lichess access was not granted.'
        : `Lichess sign-in failed: ${query.get('error_description') ?? query.get('error')}`,
    )
  }
  if (!pending) throw new LichessAuthError('This sign-in was not started here. Try Connect Lichess again.')
  const { verifier, state } = JSON.parse(pending) as { verifier: string; state: string }
  if (query.get('state') !== state) throw new LichessAuthError('Sign-in check failed (state mismatch). Try again.')
  const code = query.get('code')
  if (!code) throw new LichessAuthError('Lichess sent no authorization code.')

  const response = await doFetch(`${LICHESS}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: callbackUrl(),
      client_id: CLIENT_ID,
    }),
  })
  if (!response.ok) throw new LichessAuthError(`Lichess refused the sign-in (HTTP ${response.status}).`)
  const body = (await response.json()) as { access_token: string; expires_in?: number }
  const token: StoredToken = {
    accessToken: body.access_token,
    expiresAt: body.expires_in ? new Date(Date.now() + body.expires_in * 1000).toISOString() : null,
  }
  local.setItem(TOKEN_KEY, JSON.stringify(token))
  return token
}

export function getToken(local: Storage = localStorage): StoredToken | null {
  const raw = local.getItem(TOKEN_KEY)
  if (!raw) return null
  const token = JSON.parse(raw) as StoredToken
  if (token.expiresAt && Date.parse(token.expiresAt) < Date.now()) {
    local.removeItem(TOKEN_KEY)
    return null
  }
  return token
}

export function forgetToken(local: Storage = localStorage) {
  local.removeItem(TOKEN_KEY)
}

// Revokes the token at Lichess (best effort) and forgets it here.
export async function disconnect(doFetch: typeof fetch = fetch, local: Storage = localStorage) {
  const token = getToken(local)
  forgetToken(local)
  if (token) {
    await doFetch(`${LICHESS}/api/token`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token.accessToken}` },
    }).catch(() => undefined)
  }
}
