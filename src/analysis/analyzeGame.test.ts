import { describe, expect, it } from 'vitest'
import { parseGamePgn } from '../chess/pgn'
import { toGameRecord } from '../chesscom/convert'
import { CHECKMATE_CP, type GameRecord } from '../data/types'
import { chessComGame } from '../test/fakes'
import { fakeEngine } from '../test/fakeEngine'
import { analyzeGame, parseTimeControl, timeSpent, uciLineToSan, whiteScore } from './analyzeGame'

function sampleGame(username = 'TestMe'): GameRecord {
  const result = toGameRecord(chessComGame(), username)
  if (!result.ok) throw new Error(result.reason)
  return result.game
}

// The sample game: 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6 4.Qxf7#. Positions 0-7.
const fens = (() => {
  const moves = parseGamePgn(sampleGame().pgn).moves
  return [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)]
})()

// Scores from the side to move, as the engine reports them.
const table = {
  [fens[0]]: { score: { cp: 30, mate: null }, bestMove: 'e2e4', pv: ['e2e4', 'e7e5'] },
  [fens[1]]: { score: { cp: -30, mate: null }, bestMove: 'e7e5' },
  [fens[2]]: { score: { cp: 40, mate: null }, bestMove: 'g1f3', pv: ['g1f3', 'b8c6', 'f1b5'] },
  [fens[3]]: { score: { cp: -40, mate: null }, bestMove: 'b8c6' },
  [fens[4]]: { score: { cp: 50, mate: null }, bestMove: 'd1h5' },
  [fens[5]]: { score: { cp: -60, mate: null }, bestMove: 'g7g6', pv: ['g7g6'] },
  [fens[6]]: { score: { cp: null, mate: 1 }, bestMove: 'h5f7', pv: ['h5f7'] },
  [fens[7]]: { score: { cp: null, mate: 0 }, bestMove: null, pv: [] },
}

describe('analyzeGame', () => {
  it('searches every position once, in order', async () => {
    const engine = fakeEngine(table)
    await analyzeGame(sampleGame(), engine, { depth: 12 })
    expect(engine.asked).toEqual(fens)
  })

  it('keeps White-side scores for every position', async () => {
    const { analysis } = await analyzeGame(sampleGame(), fakeEngine(table), { depth: 12 })
    expect(analysis.evals).toEqual([
      { cp: 30, mate: null },
      { cp: 30, mate: null },
      { cp: 40, mate: null },
      { cp: 40, mate: null },
      { cp: 50, mate: null },
      { cp: 60, mate: null },
      { cp: null, mate: 1 },
      { cp: CHECKMATE_CP, mate: null },
    ])
    expect(analysis).toMatchObject({ engine: 'Fake Stockfish', depth: 12 })
  })

  it('records only my moves, with labels, best lines and time spent', async () => {
    const { moves, analysis } = await analyzeGame(sampleGame(), fakeEngine(table), { depth: 12 })
    expect(moves.map((m) => [m.ply, m.san, m.label])).toEqual([
      [1, 'e4', 'best'],
      [3, 'Bc4', 'good'],
      [5, 'Qh5', 'best'],
      [7, 'Qxf7#', 'best'],
    ])
    const bc4 = moves[1]
    expect(bc4.bestMove).toBe('g1f3')
    expect(bc4.bestLine).toEqual(['Nf3', 'Nc6', 'Bb5'])
    expect(bc4.cost).toBe(0)
    expect(bc4.phase).toBe('opening')
    expect(moves.map((m) => m.timeSpentMs)).toEqual([700, 2500, 900, 800])
    expect(moves[3].evalAfter).toEqual({ cp: CHECKMATE_CP, mate: null })
    expect(moves[3].winAfter).toBeGreaterThan(97)
    expect(analysis.accuracy).toBe(100)
  })

  it('scores from my side when I am Black', async () => {
    const { moves } = await analyzeGame(sampleGame('rival'), fakeEngine(table), { depth: 12 })
    expect(moves.map((m) => m.san)).toEqual(['e5', 'Nc6', 'Nf6'])
    const nf6 = moves[2]
    expect(nf6.evalBefore).toEqual({ cp: -60, mate: null })
    expect(nf6.evalAfter).toEqual({ cp: null, mate: -1 })
    expect(nf6.label).toBe('blunder')
    expect(nf6.bestLine).toEqual(['g6'])
  })

  it('stops when asked', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      analyzeGame(sampleGame(), fakeEngine(table), { depth: 12, signal: controller.signal }),
    ).rejects.toThrow()
  })
})

describe('whiteScore', () => {
  it('turns a checkmate into a decisive score for the side that mated', () => {
    const blackToMove = fens[7]
    expect(whiteScore({ score: { cp: null, mate: 0 }, bestMove: null, pv: [], depth: 0 }, blackToMove)).toEqual({
      cp: CHECKMATE_CP,
      mate: null,
    })
  })
})

describe('time helpers', () => {
  it('parses chess.com time controls', () => {
    expect(parseTimeControl('180')).toEqual({ baseMs: 180000, incMs: 0 })
    expect(parseTimeControl('600+5')).toEqual({ baseMs: 600000, incMs: 5000 })
    expect(parseTimeControl('1/259200')).toBeNull()
  })

  it('adds the increment back when working out time spent', () => {
    const moves = [
      { color: 'white', clockMs: 59000 },
      { color: 'black', clockMs: 60000 },
      { color: 'white', clockMs: 55000 },
    ] as Parameters<typeof timeSpent>[0]
    expect(timeSpent(moves, '60+2')).toEqual([3000, 2000, 6000])
    expect(timeSpent(moves, '1/86400')).toEqual([null, null, null])
  })

  it('stops a best line at the first illegal move', () => {
    expect(uciLineToSan(fens[0], ['e2e4', 'e2e4', 'd7d5'])).toEqual(['e4'])
  })
})
