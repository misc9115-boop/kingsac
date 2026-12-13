import { describe, expect, it } from 'vitest'
import type { GameInsights, GameRecord, MoveRecord } from '../data/types'
import { endgameStats } from './endgames'
import { openingStats, principleStats } from './openings'
import { timeStats } from './time'

const baseInsights: GameInsights = {
  opening: null,
  principles: [],
  bestCp: 0,
  worstCp: 0,
  endgameAt: null,
  endgameCp: null,
  badPawnEndingTrades: [],
  baseMs: 180000,
  lowestClockMs: 60000,
}

function game(url: string, over: Partial<GameRecord> = {}, insights: Partial<GameInsights> = {}): GameRecord {
  return {
    url,
    timeClass: 'blitz',
    timeControl: '180',
    endTime: '2026-12-01T00:00:00.000Z',
    rated: true,
    myColor: 'white',
    myRating: 500,
    oppName: `opp-${url}`,
    oppRating: 500,
    result: 'win',
    termination: 'resigned',
    eco: null,
    openingName: null,
    pgn: '',
    moveCount: 40,
    analyzedAt: '2026-12-02T00:00:00.000Z',
    insights: { ...baseInsights, ...insights },
    ...over,
  }
}

function move(gameUrl: string, ply: number, over: Partial<MoveRecord> = {}): MoveRecord {
  return {
    gameUrl,
    ply,
    san: 'e4',
    uci: 'e2e4',
    fenBefore: 'fen',
    evalBefore: { cp: 0, mate: null },
    evalAfter: { cp: 0, mate: null },
    bestMove: 'e2e4',
    bestLine: ['e4'],
    winBefore: 50,
    winAfter: 50,
    cost: 0,
    label: 'good',
    phase: 'opening',
    clockLeftMs: 170000,
    timeSpentMs: 5000,
    ...over,
  }
}

const italian = (leftBookAt: number, leftBookByMe: boolean) => ({
  eco: 'C50',
  name: 'Italian Game: Giuoco Piano',
  family: 'Italian Game',
  bookLine: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
  namedAt: 6,
  leftBookAt,
  leftBookByMe,
})

describe('openingStats', () => {
  it('groups games by family and colour with results and costs', () => {
    const games = [
      game('a', { result: 'win' }, { opening: italian(9, true) }),
      game('b', { result: 'loss' }, { opening: italian(9, true) }),
      game('c', { result: 'draw', myColor: 'black' }, { opening: italian(8, false) }),
      game('d', {}, { opening: null }),
    ]
    const moves = [
      move('a', 9, { san: 'Ng5', cost: 12, label: 'mistake' }),
      move('b', 9, { san: 'Ng5', cost: 20, label: 'blunder' }),
      move('a', 11, { cost: 2, phase: 'middlegame' }),
    ]
    const rows = openingStats(games, moves)
    const white = rows.find((r) => r.color === 'white' && r.key === 'Italian Game')!
    expect(white).toMatchObject({ games: 2, wins: 1, losses: 1, draws: 0, avgOpeningCost: 16, avgBookPlies: 8 })
    expect(white.leftBookByMeShare).toBe(1)
    expect(white.commonFirstMistake).toMatchObject({ ply: 9, san: 'Ng5', count: 2 })
    expect(white.commonExit).toMatchObject({ ply: 9, san: 'Ng5', count: 2, label: 'mistake' })
    expect(rows.find((r) => r.key === 'Other openings')?.games).toBe(1)
    expect(rows.find((r) => r.color === 'black')?.draws).toBe(1)
  })
})

describe('principleStats', () => {
  it('counts each habit and how often those games were lost', () => {
    const stats = principleStats([
      game('a', { result: 'loss' }, { principles: ['early_queen'] }),
      game('b', { result: 'win' }, { principles: ['early_queen', 'no_castle'] }),
      game('c'),
    ])
    expect(stats[0]).toEqual({ flag: 'early_queen', games: 2, share: 2 / 3, lossShare: 0.5 })
  })
})

describe('endgameStats', () => {
  it('finds failed conversions, saves and lost level endgames', () => {
    const games = [
      game('won', { result: 'win' }, { bestCp: 450 }),
      game('blown', { result: 'draw' }, { bestCp: 500 }),
      game('saved', { result: 'draw' }, { worstCp: -600 }),
      game('level', { result: 'loss' }, { endgameAt: 50, endgameCp: 40 }),
    ]
    const moves = [
      move('level', 61, { phase: 'endgame', label: 'blunder', tags: ['hung_piece'] }),
      move('level', 63, { phase: 'endgame' }),
    ]
    const stats = endgameStats(games, moves)
    expect(stats.wonFromWinning).toBe(1)
    expect(stats.failedConversions.map((g) => g.url)).toEqual(['blown'])
    expect(stats.saves.map((g) => g.url)).toEqual(['saved'])
    expect(stats.lostEqualEndgames.map((g) => g.url)).toEqual(['level'])
    expect(stats).toMatchObject({ reachedEndgame: 1, endgameMistakes: 1, endgameMovesPlayed: 2 })
    expect(stats.topEndgameTags).toEqual([{ tag: 'hung_piece', count: 1 }])
  })
})

describe('timeStats', () => {
  it('compares mistakes on rushed, low-clock and other moves', () => {
    const games = [
      game('t', { result: 'loss', termination: 'timeout' }, { lowestClockMs: 9000 }),
      game('d', { timeClass: 'daily', timeControl: '1/86400' }, { baseMs: null }),
    ]
    const moves = [
      move('t', 1, { timeSpentMs: 800, label: 'blunder' }), // rushed
      move('t', 3, { timeSpentMs: 900 }), // rushed
      move('t', 21, { timeSpentMs: 4000, clockLeftMs: 15000, label: 'mistake', phase: 'middlegame' }), // low clock
      move('t', 5, { timeSpentMs: 6000 }), // normal
      move('d', 1, { timeSpentMs: null, clockLeftMs: null }),
    ]
    const stats = timeStats(games, moves)
    expect(stats.games).toBe(1)
    expect(stats.rushed).toEqual({ moves: 2, errors: 1, rate: 0.5 })
    expect(stats.lowClock).toEqual({ moves: 1, errors: 1, rate: 1 })
    expect(stats.normal).toEqual({ moves: 1, errors: 0, rate: 0 })
    expect(stats).toMatchObject({ timeoutLosses: 1, lossesTotal: 1, gamesBelowLowClock: 1 })
    expect(stats.avgOpeningMoveMs).toBeCloseTo((800 + 900 + 6000) / 3)
  })
})
