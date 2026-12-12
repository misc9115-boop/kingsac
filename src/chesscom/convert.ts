import { parseGamePgn } from '../chess/pgn'
import { TIME_CLASSES, type Color, type GameRecord, type TimeClass } from '../data/types'
import type { ChessComGame } from './types'

export type SkipReason = 'not_mine' | 'variant' | 'bullet_or_other' | 'no_pgn' | 'bad_pgn'

export type ConvertResult = { ok: true; game: GameRecord } | { ok: false; reason: SkipReason }

// "https://www.chess.com/openings/Italian-Game-Knight-Attack" -> "Italian Game Knight Attack"
export function openingNameFromUrl(url: string | undefined | null): string | null {
  if (!url) return null
  const slug = url.split('/openings/')[1]
  if (!slug) return null
  return decodeURIComponent(slug).replace(/-/g, ' ').trim() || null
}

// "180" -> "3 min", "180+2" -> "3 | 2", "600" -> "10 min", "1/259200" -> "3 days / move"
export function timeControlLabel(timeControl: string): string {
  const daily = timeControl.match(/^1\/(\d+)$/)
  if (daily) {
    const days = Number(daily[1]) / 86400
    return `${days} ${days === 1 ? 'day' : 'days'} / move`
  }
  const live = timeControl.match(/^(\d+)(?:\+(\d+))?$/)
  if (!live) return timeControl
  const minutes = Number(live[1]) / 60
  const base = Number.isInteger(minutes) ? String(minutes) : minutes.toFixed(1)
  return live[2] && live[2] !== '0' ? `${base} | ${live[2]}` : `${base} min`
}

export function toGameRecord(game: ChessComGame, username: string): ConvertResult {
  const me = username.toLowerCase()
  let myColor: Color
  if (game.white.username.toLowerCase() === me) myColor = 'white'
  else if (game.black.username.toLowerCase() === me) myColor = 'black'
  else return { ok: false, reason: 'not_mine' }

  if (game.rules !== 'chess') return { ok: false, reason: 'variant' }
  if (!(TIME_CLASSES as readonly string[]).includes(game.time_class)) {
    return { ok: false, reason: 'bullet_or_other' }
  }
  if (!game.pgn) return { ok: false, reason: 'no_pgn' }

  let parsed
  try {
    parsed = parseGamePgn(game.pgn)
  } catch {
    return { ok: false, reason: 'bad_pgn' }
  }

  const mine = myColor === 'white' ? game.white : game.black
  const theirs = myColor === 'white' ? game.black : game.white
  const result = mine.result === 'win' ? 'win' : theirs.result === 'win' ? 'loss' : 'draw'
  // The loser's code says how the game ended; for a draw both sides share it.
  const termination = result === 'win' ? theirs.result : mine.result

  return {
    ok: true,
    game: {
      url: game.url,
      timeClass: game.time_class as TimeClass,
      timeControl: game.time_control,
      endTime: new Date(game.end_time * 1000).toISOString(),
      rated: game.rated ?? true,
      myColor,
      myRating: mine.rating ?? null,
      oppName: theirs.username,
      oppRating: theirs.rating ?? null,
      result,
      termination,
      eco: parsed.headers.ECO ?? null,
      openingName: openingNameFromUrl(parsed.headers.ECOUrl ?? game.eco),
      pgn: game.pgn,
      moveCount: parsed.moves.length,
      analyzedAt: null,
    },
  }
}
