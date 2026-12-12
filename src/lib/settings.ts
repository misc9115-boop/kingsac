export interface Settings {
  chesscomUsername: string
  gamesPerControl: number
}

export const DEFAULT_GAMES_PER_CONTROL = 100
export const MAX_GAMES_PER_CONTROL = 500

// A basic sanity check only: no spaces or URL characters. Whether the account
// exists is checked against chess.com when games are imported (phase 2).
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{1,50}$/

export function validateSettings(input: {
  chesscomUsername: string
  gamesPerControl: string | number
}): { ok: true; value: Settings } | { ok: false; error: string } {
  const username = input.chesscomUsername.trim()
  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      error: 'Enter a chess.com username (letters, digits, _ or -, no spaces).',
    }
  }
  const count = Number(input.gamesPerControl)
  if (!Number.isInteger(count) || count < 1 || count > MAX_GAMES_PER_CONTROL) {
    return {
      ok: false,
      error: `Games per time control must be a whole number from 1 to ${MAX_GAMES_PER_CONTROL}.`,
    }
  }
  return { ok: true, value: { chesscomUsername: username, gamesPerControl: count } }
}
