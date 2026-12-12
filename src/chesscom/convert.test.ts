import { describe, expect, it } from 'vitest'
import { chessComGame } from '../test/fakes'
import { openingNameFromUrl, timeControlLabel, toGameRecord } from './convert'

describe('toGameRecord', () => {
  it('converts my win as White, matching the username case-insensitively', () => {
    const result = toGameRecord(chessComGame(), 'testme')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.game).toMatchObject({
      timeClass: 'blitz',
      timeControl: '180',
      endTime: '2026-12-12T22:28:59.000Z',
      myColor: 'white',
      myRating: 500,
      oppName: 'rival',
      oppRating: 510,
      result: 'win',
      termination: 'checkmated',
      eco: 'C50',
      openingName: 'Italian Game',
      moveCount: 7,
      analyzedAt: null,
    })
  })

  it('records a loss as Black with my own result code', () => {
    const game = chessComGame({
      white: { username: 'rival', rating: 535, result: 'win' },
      black: { username: 'TestMe', rating: 496, result: 'timeout' },
    })
    const result = toGameRecord(game, 'TestMe')
    expect(result.ok && result.game).toMatchObject({ myColor: 'black', result: 'loss', termination: 'timeout' })
  })

  it('treats any game without a winner as a draw', () => {
    const game = chessComGame({
      white: { username: 'TestMe', result: 'insufficient' },
      black: { username: 'rival', result: 'timevsinsufficient' },
    })
    const result = toGameRecord(game, 'TestMe')
    expect(result.ok && result.game).toMatchObject({ result: 'draw', termination: 'insufficient' })
  })

  it('skips games that are not mine, variants, bullet and broken PGNs', () => {
    expect(toGameRecord(chessComGame(), 'someone-else')).toEqual({ ok: false, reason: 'not_mine' })
    expect(toGameRecord(chessComGame({ rules: 'chess960' }), 'TestMe')).toEqual({ ok: false, reason: 'variant' })
    expect(toGameRecord(chessComGame({ time_class: 'bullet' }), 'TestMe')).toEqual({
      ok: false,
      reason: 'bullet_or_other',
    })
    expect(toGameRecord(chessComGame({ pgn: '1. e4 e5 2. Ke4' }), 'TestMe')).toEqual({
      ok: false,
      reason: 'bad_pgn',
    })
  })
})

describe('openingNameFromUrl', () => {
  it('turns a chess.com openings URL into a name', () => {
    expect(
      openingNameFromUrl('https://www.chess.com/openings/Italian-Game-Knight-Attack-Normal-Variation-5.exd5'),
    ).toBe('Italian Game Knight Attack Normal Variation 5.exd5')
    expect(openingNameFromUrl(undefined)).toBeNull()
    expect(openingNameFromUrl('https://example.com/other')).toBeNull()
  })
})

describe('timeControlLabel', () => {
  it('labels live and daily time controls', () => {
    expect(timeControlLabel('180')).toBe('3 min')
    expect(timeControlLabel('600')).toBe('10 min')
    expect(timeControlLabel('180+2')).toBe('3 | 2')
    expect(timeControlLabel('1/259200')).toBe('3 days / move')
    expect(timeControlLabel('1/86400')).toBe('1 day / move')
  })
})
