import { describe, expect, it } from 'vitest'
import type { EngineScore, GameInsights, GameRecord, MoveRecord } from '../data/types'
import { opponentGift, summarizeGame } from './gameSummary'

const insights = (over: Partial<GameInsights> = {}): GameInsights => ({
  opening: null,
  principles: [],
  bestCp: 50,
  worstCp: -50,
  endgameAt: null,
  endgameCp: null,
  badPawnEndingTrades: [],
  baseMs: 180000,
  lowestClockMs: 60000,
  ...over,
})

function game(over: Partial<GameRecord> = {}, ins: Partial<GameInsights> = {}): GameRecord {
  return {
    url: 'g',
    timeClass: 'blitz',
    timeControl: '180',
    endTime: '2026-12-01T00:00:00.000Z',
    rated: true,
    myColor: 'white',
    myRating: 500,
    oppName: 'opp',
    oppRating: 500,
    result: 'win',
    termination: 'resigned',
    eco: null,
    openingName: null,
    pgn: '',
    moveCount: 40,
    analyzedAt: '2026-12-02T00:00:00.000Z',
    insights: insights(ins),
    ...over,
  }
}

function move(ply: number, over: Partial<MoveRecord> = {}): MoveRecord {
  return {
    gameUrl: 'g',
    ply,
    san: 'Nf3',
    uci: 'g1f3',
    fenBefore: 'fen',
    evalBefore: { cp: 0, mate: null },
    evalAfter: { cp: 0, mate: null },
    bestMove: 'g1f3',
    bestLine: ['Nf3'],
    winBefore: 50,
    winAfter: 50,
    cost: 0,
    label: 'good',
    phase: ply <= 20 ? 'opening' : 'middlegame',
    clockLeftMs: 170000,
    timeSpentMs: 5000,
    ...over,
  }
}

// White's moves are the odd plies.
const whiteMoves = (n: number, over: (ply: number) => Partial<MoveRecord> = () => ({})) =>
  Array.from({ length: n }, (_, i) => move(2 * i + 1, over(2 * i + 1)))
const flat = (n: number): EngineScore[] => Array.from({ length: n }, () => ({ cp: 0, mate: null }))

describe('summarizeGame', () => {
  it('praises a clean, converted game and finds no problems', () => {
    const s = summarizeGame(game({}, { bestCp: 400 }), whiteMoves(12), flat(25))
    const texts = s.good.map((p) => p.text)
    expect(texts).toContain('All 12 of your moves were best or good moves.')
    expect(texts).toContain('No mistakes or blunders all game.')
    expect(texts).toContain('You reached a winning position and went on to win it.')
    expect(texts).toContain('You kept more than 10% of your clock all game.')
    expect(texts.some((t) => t.startsWith('Your opening followed the principles'))).toBe(true)
    expect(s.problems).toEqual([])
    expect(s.counts).toEqual({ best: 0, good: 12, inaccuracy: 0, mistake: 0, blunder: 0 })
  })

  it('lists the costliest mistakes, repeated kinds, clock trouble and opening habits', () => {
    const moves = whiteMoves(20, (ply) => {
      if (ply === 15) return { san: 'Bd3', label: 'blunder', cost: 40, winBefore: 70, winAfter: 30, tags: ['hung_piece'] }
      if (ply === 21) return { san: 'Qe2', label: 'mistake', cost: 12, winBefore: 50, winAfter: 38, tags: ['hung_piece'], timeSpentMs: 1000 }
      if (ply === 31) return { san: 'Rd1', label: 'mistake', cost: 11, winBefore: 40, winAfter: 29, tags: ['missed_fork'], clockLeftMs: 10000 }
      if (ply === 33) return { label: 'inaccuracy', cost: 6, tags: ['other'] }
      return {}
    })
    const s = summarizeGame(game({}, { principles: ['early_queen'] }), moves, flat(41))
    const texts = s.problems.map((p) => p.text)
    // The three costliest, in game order, each linked to its move and tip.
    expect(s.problems.slice(0, 3)).toEqual([
      { text: '8. Bd3 (blunder): hung a piece. Your winning chances went from 70% to 30%.', ply: 15, tipId: 'hanging-pieces' },
      { text: '11. Qe2 (mistake): hung a piece. Your winning chances went from 50% to 38%.', ply: 21, tipId: 'hanging-pieces' },
      { text: '16. Rd1 (mistake): missed a fork. Your winning chances went from 40% to 29%.', ply: 31, tipId: 'checks-captures-threats' },
    ])
    // A repeated kind comes with the advice for this game's time control.
    expect(texts[3]).toMatch(/^Leaving pieces unprotected happened 2 times this game\. In Blitz, /)
    expect(texts).toContain('1 mistake came with less than 10% of your clock left.')
    expect(texts).toContain('1 mistake played in under 2 seconds while you still had time.')
    // Inaccuracies don't make the list, and the list stops at six.
    expect(texts.some((t) => t.includes('(inaccuracy)'))).toBe(false)
    expect(texts).toHaveLength(6)
    expect(texts.some((t) => t.startsWith('Queen out early.'))).toBe(false)
    expect(s.good.map((p) => p.text).some((t) => t.startsWith('No mistakes'))).toBe(false)
  })

  it('puts a thrown-away win and a loss on time ahead of opening habits', () => {
    const s = summarizeGame(
      game({ result: 'loss', termination: 'timeout' }, { bestCp: 400, principles: ['early_queen', 'no_castle'] }),
      whiteMoves(12),
      flat(25),
    )
    expect(s.problems.map((p) => p.text)).toEqual([
      'You had a winning position (+3 or better) but lost.',
      'You lost on time.',
      expect.stringMatching(/^Queen out early\./),
      expect.stringMatching(/^Did not castle\./),
    ])
  })

  it('praises a phase with no mistakes when another phase had some', () => {
    const moves = whiteMoves(15, (ply) => (ply === 25 ? { label: 'blunder', cost: 30, winBefore: 60, winAfter: 30 } : {}))
    const s = summarizeGame(game(), moves, flat(31))
    expect(s.good.map((p) => p.text)).toContain('No mistakes or blunders in the opening (10 moves).')
    expect(s.good.map((p) => p.text).some((t) => t.includes('middlegame'))).toBe(false)
  })

  it('leaves the clock out of Daily games', () => {
    const moves = whiteMoves(12, (ply) =>
      ply === 5 ? { label: 'blunder', cost: 30, winBefore: 60, winAfter: 30, timeSpentMs: 500, clockLeftMs: 1000 } : {},
    )
    const s = summarizeGame(game({ timeClass: 'daily' }, { baseMs: null, lowestClockMs: null }), moves, flat(25))
    expect(s.problems.map((p) => p.text).some((t) => /clock|seconds/.test(t))).toBe(false)
    expect(s.good.map((p) => p.text).some((t) => /clock/.test(t))).toBe(false)
  })

  it('credits punishing an opponent mistake and flags a missed one', () => {
    // Black's 1...move (ply 2) throws away 3 pawns; my reply at ply 3 is good.
    const evals: EngineScore[] = [{ cp: 0, mate: null }, { cp: 0, mate: null }, { cp: 300, mate: null }, ...flat(10)]
    const punished = summarizeGame(game(), whiteMoves(6), evals)
    expect(punished.good).toContainEqual({ text: 'You made the most of 1 mistake by your opponent with a good reply.', ply: 3 })

    const missed = summarizeGame(
      game(),
      whiteMoves(6, (ply) => (ply === 3 ? { label: 'mistake', cost: 20, winBefore: 76, winAfter: 56 } : {})),
      evals,
    )
    expect(missed.problems.map((p) => p.text)).toContain(
      'Your opponent made 1 mistake that you answered with a mistake of your own.',
    )
  })
})

describe('opponentGift', () => {
  it('reads my winning chances before and after their move, from either side', () => {
    const evals: EngineScore[] = [{ cp: 0, mate: null }, { cp: -300, mate: null }]
    const asBlack = opponentGift(evals, 1, 'black')!
    expect(asBlack.before).toBeCloseTo(50)
    expect(asBlack.after).toBeGreaterThan(70)
    expect(opponentGift(evals, 5, 'black')).toBeNull()
  })
})
