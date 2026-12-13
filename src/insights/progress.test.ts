import { describe, expect, it } from 'vitest'
import type { GameInsights, GameRecord, MoveRecord } from '../data/types'
import { comparePeriods, weeklyProgress, weekStart } from './progress'
import { rankWeaknesses } from './weaknesses'

function game(url: string, endTime: string, over: Partial<GameRecord> = {}, insights: Partial<GameInsights> = {}): GameRecord {
  return {
    url,
    endTime,
    result: 'win',
    accuracy: 80,
    timeClass: 'blitz',
    insights: { baseMs: 180000, lowestClockMs: 60000, ...insights } as GameInsights,
    ...over,
  } as GameRecord
}

function mistake(gameUrl: string, cost: number, label: MoveRecord['label'], tags: MoveRecord['tags'], ply = 10): MoveRecord {
  return { gameUrl, ply, san: 'Nf6', cost, label, tags } as MoveRecord
}

describe('weekly progress', () => {
  it('starts weeks on Monday (UTC)', () => {
    expect(weekStart('2026-12-13T23:59:00Z')).toBe('2026-12-07') // a Sunday
    expect(weekStart('2026-12-14T00:00:00Z')).toBe('2026-12-14') // a Monday
  })

  it('averages accuracy, counts blunders and time trouble per week', () => {
    const games = [
      game('a', '2026-12-08T10:00:00Z', { accuracy: 70, result: 'loss' }, { lowestClockMs: 10000 }),
      game('b', '2026-12-09T10:00:00Z', { accuracy: 90 }),
      game('c', '2026-12-15T10:00:00Z', { accuracy: null, timeClass: 'daily' }, { baseMs: null, lowestClockMs: null }),
    ]
    const moves = [mistake('a', 20, 'blunder', ['hung_piece']), mistake('a', 12, 'mistake', ['other'], 12), mistake('b', 3, 'inaccuracy', [])]
    const [first, second] = weeklyProgress(games, moves)
    expect(first).toEqual({
      weekStart: '2026-12-07',
      games: 2,
      accuracy: 80,
      blundersPerGame: 0.5,
      mistakesPerGame: 1,
      lowClockShare: 0.5,
      scoreShare: 0.5,
    })
    expect(second).toMatchObject({ weekStart: '2026-12-14', games: 1, accuracy: null, lowClockShare: null })
  })

  it('compares recent games with earlier ones', () => {
    const games = [game('old', '2026-10-01T00:00:00Z', { accuracy: 60 }), game('new', '2026-12-10T00:00:00Z', { accuracy: 75 })]
    const moves = [mistake('old', 30, 'blunder', ['hung_piece']), mistake('new', 10, 'mistake', ['missed_fork'])]
    const { recent, earlier } = comparePeriods(games, moves, new Date('2026-11-10T00:00:00Z'))
    expect(recent).toMatchObject({ games: 1, accuracy: 75, blundersPerGame: 0 })
    expect(recent.costByGroup.get('missed')).toBe(10)
    expect(earlier).toMatchObject({ games: 1, accuracy: 60, blundersPerGame: 1 })
    expect(earlier.costByGroup.get('hanging')).toBe(30)
  })
})

describe('rankWeaknesses', () => {
  it('groups mistakes by their main tag and ranks by cost per game', () => {
    const games = [game('a', '2026-12-08T00:00:00Z'), game('b', '2026-12-09T00:00:00Z')]
    const moves = [
      mistake('a', 20, 'blunder', ['hung_piece']),
      mistake('b', 25, 'blunder', ['loses_material'], 14),
      mistake('a', 30, 'blunder', ['allowed_mate', 'hung_piece'], 20),
      mistake('b', 11, 'mistake', undefined, 22),
      mistake('b', 9, 'inaccuracy', ['hung_piece'], 24),
      mistake('elsewhere', 50, 'blunder', ['hung_piece']),
    ]
    const ranked = rankWeaknesses(games, moves)
    expect(ranked.map((w) => [w.group, w.count, w.costPerGame])).toEqual([
      ['hanging', 2, 22.5],
      ['mates', 1, 15],
      ['positional', 1, 5.5],
    ])
    expect(ranked[0].worst.ply).toBe(14)
    expect(rankWeaknesses([], moves)).toEqual([])
  })
})
