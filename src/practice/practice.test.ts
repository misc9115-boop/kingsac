import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameInsights, GameRecord, MoveRecord } from '../data/types'
import { loadBook } from '../openings/book'
import { goodEnough, judgeMove, mergePuzzles, puzzlesFromMoves, sanLineToUci } from './puzzles'
import { lineKey, lineOptions, pgnMoves, slotOf, suggestRepertoire, syncLineItems } from './repertoire'
import { BOX_DAYS, newItem, NEW_PER_DAY, review, sessionQueue } from './schedule'
import type { PracticeItem } from './types'

const NOW = new Date('2026-12-13T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000

describe('review schedule', () => {
  it('moves a solved item up a box and a missed one back to the start', () => {
    let item = newItem({ key: 'k', kind: 'mine' }, NOW)
    item = review(item, true, NOW)
    expect(item).toMatchObject({ box: 1, attempts: 1, solved: 1, lastResult: 'solved', firstSeenAt: NOW.toISOString() })
    expect(Date.parse(item.dueAt) - NOW.getTime()).toBe(BOX_DAYS[1] * DAY)
    item = review(item, true, NOW)
    expect(Date.parse(item.dueAt) - NOW.getTime()).toBe(3 * DAY)
    const later = new Date(NOW.getTime() + 5 * DAY)
    item = review(item, false, later)
    expect(item).toMatchObject({ box: 0, attempts: 3, solved: 2, lastResult: 'failed', firstSeenAt: NOW.toISOString() })
    expect(Date.parse(item.dueAt) - later.getTime()).toBe(10 * 60 * 1000)
  })

  it('lets new drills and Lichess puzzles take turns with my positions', () => {
    const mine = Array.from({ length: 12 }, (_, i) => newItem({ key: `mine${i}`, kind: 'mine' }, new Date(NOW.getTime() + i)))
    const line = newItem({ key: 'line0', kind: 'line' }, new Date(NOW.getTime() + 100))
    const lichess = newItem({ key: 'lichess0', kind: 'lichess' }, new Date(NOW.getTime() + 200))
    const queue = sessionQueue([...mine, line, lichess], NOW).map((i) => i.key)
    expect(queue.slice(0, 4)).toEqual(['mine0', 'line0', 'lichess0', 'mine1'])
    expect(queue).toHaveLength(NEW_PER_DAY)
  })

  it('stops at the last box', () => {
    let item = newItem({ key: 'k', kind: 'mine' }, NOW)
    for (let i = 0; i < 10; i++) item = review(item, true, NOW)
    expect(item.box).toBe(BOX_DAYS.length - 1)
  })

  it('puts due reviews first and limits new items a day', () => {
    const fresh = Array.from({ length: 15 }, (_, i) => newItem({ key: `new${i}`, kind: 'mine' }, new Date(NOW.getTime() + i)))
    const seenYesterday = review(newItem({ key: 'old', kind: 'mine' }, NOW), true, new Date(NOW.getTime() - DAY))
    const yesterday = new Date(NOW.getTime() - DAY)
    // Solved twice yesterday: due in two days.
    const notDue = review(review(newItem({ key: 'later', kind: 'mine' }, NOW), true, yesterday), true, yesterday)
    const queue = sessionQueue([...fresh, seenYesterday, notDue], NOW)
    expect(queue[0].key).toBe('old')
    expect(queue.map((i) => i.key)).not.toContain('later')
    expect(queue.filter((i) => i.attempts === 0)).toHaveLength(NEW_PER_DAY)
    expect(queue[1].key).toBe('new0')

    // Three new items were started earlier today: seven more new ones.
    const startedToday = fresh.slice(0, 3).map((i) => review(i, true, NOW))
    const rest = sessionQueue([...startedToday, ...fresh.slice(3)], new Date(NOW.getTime() + 1000))
    expect(rest.filter((i) => i.attempts === 0)).toHaveLength(NEW_PER_DAY - 3)
  })
})

// 1.e4 e5 2.Bc4 Nc6 3.Qh5, Black to move: Nf6?? allows Qxf7#; g6 holds.
const BEFORE_NF6 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'

function blunder(over: Partial<MoveRecord> = {}): MoveRecord {
  return {
    gameUrl: 'g1',
    ply: 6,
    san: 'Nf6',
    uci: 'g8f6',
    fenBefore: BEFORE_NF6,
    evalBefore: { cp: -50, mate: null },
    evalAfter: { cp: null, mate: 1 },
    bestMove: 'g7g6',
    bestLine: ['g6', 'Qf3', 'Nf6'],
    winBefore: 55,
    winAfter: 0,
    cost: 55,
    label: 'blunder',
    phase: 'opening',
    clockLeftMs: null,
    timeSpentMs: null,
    tags: ['allowed_mate'],
    ...over,
  }
}

describe('puzzles from my mistakes', () => {
  it('turns mistakes and blunders into find-the-better-move puzzles', () => {
    const items = puzzlesFromMoves([blunder(), blunder({ ply: 8, label: 'inaccuracy' }), blunder({ ply: 10, label: 'good' })], NOW)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ key: 'mine:g1#6', kind: 'mine', box: 0 })
    expect(items[0].puzzle).toMatchObject({ fen: BEFORE_NF6, solution: ['g7g6', 'h5f3', 'g8f6'], played: 'Nf6', winBefore: 55 })
  })

  it('keeps progress when a game is analysed again', () => {
    const [first] = puzzlesFromMoves([blunder()], NOW)
    const practised = review(first, true, NOW)
    const [again] = puzzlesFromMoves([blunder({ bestLine: ['g6', 'Qe2'] })], NOW)
    const [changed] = mergePuzzles([practised], [again])
    expect(changed).toMatchObject({ box: 1, attempts: 1 })
    expect(changed.puzzle?.solution).toEqual(['g7g6', 'h5e2'])
    expect(mergePuzzles([practised], puzzlesFromMoves([blunder()], NOW))).toEqual([])
  })

  it('converts SAN lines and stops at an illegal move', () => {
    expect(sanLineToUci(new Chess().fen(), ['e4', 'e5', 'Ke3', 'Nf3'])).toEqual(['e2e4', 'e7e5'])
  })

  it('judges moves', () => {
    const [{ puzzle }] = puzzlesFromMoves([blunder()], NOW)
    expect(judgeMove(puzzle!, 'mine', 0, 'g7g6')).toBe('correct')
    expect(judgeMove(puzzle!, 'mine', 0, 'd8e7')).toBe('ask_engine')
    expect(judgeMove(puzzle!, 'lichess', 0, 'd8e7')).toBe('wrong')
    // Any mate counts in a Lichess puzzle, even if it is not the listed move.
    const mate = { fen: '6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1', lastMove: null, solution: ['a1a8'], themes: [], rating: 600 }
    expect(judgeMove(mate, 'lichess', 0, 'e1e8')).toBe('correct')
    expect(goodEnough(55, 52)).toBe(true)
    expect(goodEnough(55, 50)).toBe(false)
  })
})

function game(url: string, color: 'white' | 'black', bookLine: string, name: string, result: GameRecord['result'] = 'win'): GameRecord {
  const plies = pgnMoves(bookLine).length
  const insights = {
    opening: { eco: 'X00', name, family: name.split(':')[0], bookLine, namedAt: plies, leftBookAt: plies + 1, leftBookByMe: true },
  } as GameInsights
  return { url, myColor: color, result, insights } as GameRecord
}

describe('repertoire', () => {
  it('sorts games into slots by colour and first move', () => {
    expect(slotOf(game('a', 'white', '1. d4 d5', 'Queen'))).toBe('white')
    expect(slotOf(game('b', 'black', '1. e4 c6', 'Caro-Kann Defense'))).toBe('black_e4')
    expect(slotOf(game('c', 'black', '1. d4', "Queen's Pawn Game"))).toBe('black_d4')
    expect(slotOf(game('d', 'black', '1. c4', 'English Opening'))).toBeNull()
  })

  it('suggests lines reached at least twice, or none', () => {
    const games = [
      game('1', 'black', '1. e4 c6', 'Caro-Kann Defense', 'win'),
      game('2', 'black', '1. e4 c6', 'Caro-Kann Defense', 'loss'),
      game('3', 'black', '1. e4 c6 2. d4 d5', 'Caro-Kann Defense: Main Line', 'draw'),
      game('4', 'black', '1. d4 d5', "Queen's Pawn Game", 'win'),
    ]
    const [white, e4, d4] = suggestRepertoire(games)
    expect(white).toEqual({ slot: 'white', games: 0, lines: [] })
    expect(e4.games).toBe(3)
    expect(e4.lines).toEqual([{ name: 'Caro-Kann Defense', eco: 'X00', pgn: '1. e4 c6', games: 2, score: 0.5 }])
    expect(d4).toMatchObject({ games: 1, lines: [] })
  })

  it('offers lines from the opening list for a slot', async () => {
    const book = await loadBook()
    const caro = lineOptions(book, 'black_e4', 'caro-kann')
    expect(caro[0]).toMatchObject({ name: 'Caro-Kann Defense', pgn: '1. e4 c6' })
    expect(caro.every((l) => l.pgn.startsWith('1. e4 '))).toBe(true)
    expect(lineOptions(book, 'black_d4', 'caro-kann')).toEqual([])
    expect(lineOptions(book, 'white', '', 5)).toHaveLength(5)
  })

  it('adds drill items for new lines and removes dropped ones', () => {
    const line = { name: 'Caro-Kann Defense', eco: 'B10', pgn: '1. e4 c6' }
    const first = syncLineItems({ black_e4: [line] }, [], NOW)
    expect(first.add).toHaveLength(1)
    expect(first.add[0]).toMatchObject({ key: lineKey('black_e4', '1. e4 c6'), line: { slot: 'black_e4', moves: ['e4', 'c6'] } })
    const practised: PracticeItem = review(first.add[0], true, NOW)
    expect(syncLineItems({ black_e4: [line] }, [practised], NOW)).toEqual({ add: [], remove: [] })
    expect(syncLineItems({ black_e4: [] }, [practised], NOW)).toEqual({ add: [], remove: [practised.key] })
  })
})
