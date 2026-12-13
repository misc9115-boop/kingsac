import { describe, expect, it } from 'vitest'
import type { MoveRecord } from '../data/types'
import { explainMove } from './explain'
import { staticExchange, tagMistake } from './tactics'

type Input = Parameters<typeof tagMistake>[0]
const level = { cp: 0, mate: null }

function mistake(fenBefore: string, uci: string, san: string, rest: Partial<Input> = {}): Input {
  return {
    fenBefore,
    uci,
    san,
    bestLine: [],
    replyLine: [],
    evalBefore: level,
    evalAfter: { cp: -500, mate: null },
    ...rest,
  }
}

describe('staticExchange', () => {
  it('counts a free capture', () => {
    expect(staticExchange('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', 'exd5')).toBe(3)
  })

  it('counts the recapture', () => {
    // Queen takes a pawn defended by a pawn.
    expect(staticExchange('4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1', 'Qxd6')).toBe(-8)
  })

  it('is 0 for a move that captures nothing', () => {
    expect(staticExchange('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', 'e5')).toBe(0)
  })
})

describe('tagMistake', () => {
  it('finds a hung queen', () => {
    const result = tagMistake(
      mistake('4k3/8/8/4p3/8/8/8/3QK3 w - - 0 1', 'd1d4', 'Qd4', { replyLine: ['exd4'] }),
    )
    expect(result.tags).toContain('hung_piece')
    expect(result.facts.lost).toEqual({ piece: 'q', square: 'd4', gain: 9 })
  })

  it('does not call an even trade a hung piece', () => {
    const result = tagMistake(
      mistake('4k3/1p6/2n5/8/4B3/8/8/4K3 w - - 0 1', 'e4c6', 'Bxc6', { replyLine: ['bxc6'] }),
    )
    expect(result.tags).not.toContain('hung_piece')
  })

  it('finds a fork it allowed', () => {
    const result = tagMistake(
      mistake('4k3/8/8/8/3n4/8/7P/R3K3 w - - 0 1', 'h2h3', 'h3', { replyLine: ['Nc2+'] }),
    )
    expect(result.tags).toContain('allowed_fork')
    expect(result.facts.forked?.map((t) => t.square).sort()).toEqual(['a1', 'e1'])
  })

  it('finds a fork it missed', () => {
    const result = tagMistake(
      mistake('4k3/7p/8/8/3n4/8/8/R3K3 b - - 0 1', 'h7h6', 'h6', { bestLine: ['Nc2+', 'Kd2', 'Nxa1'] }),
    )
    expect(result.tags).toContain('missed_fork')
  })

  it('finds a pin it allowed', () => {
    const result = tagMistake(
      mistake('4k3/3n3p/8/8/8/8/8/4KB2 b - - 0 1', 'h7h6', 'h6', { replyLine: ['Bb5'] }),
    )
    expect(result.tags).toContain('allowed_pin')
    expect(result.facts.line).toEqual({
      kind: 'pin',
      front: { square: 'd7', piece: 'n' },
      back: { square: 'e8', piece: 'k' },
    })
  })

  it('finds a skewer it missed', () => {
    const result = tagMistake(
      mistake('4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', 'a1a2', 'Ra2', { bestLine: ['Re1+'] }),
    )
    expect(result.tags).toContain('missed_skewer')
    expect(result.facts.missedLine?.back).toEqual({ square: 'e8', piece: 'q' })
  })

  it('finds free material it missed', () => {
    const result = tagMistake(
      mistake('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 'e1e2', 'Ke2', { bestLine: ['Rxd5'] }),
    )
    expect(result.tags).toEqual(['missed_material'])
    expect(result.facts.missed).toEqual({ piece: 'q', square: 'd5', gain: 9 })
  })

  it('finds an allowed back-rank mate', () => {
    const result = tagMistake(
      mistake('r5k1/5ppp/8/8/8/8/1P3PPP/6K1 w - - 0 1', 'b2b3', 'b3', {
        replyLine: ['Ra1#'],
        evalAfter: { cp: null, mate: -1 },
      }),
    )
    expect(result.tags).toEqual(['allowed_mate', 'back_rank'])
    expect(result.facts.mateIn).toBe(1)
  })

  it('finds a missed mate', () => {
    const result = tagMistake(
      mistake('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'h2h3', 'h3', {
        bestLine: ['Ra8#'],
        evalBefore: { cp: null, mate: 1 },
        evalAfter: { cp: 300, mate: null },
      }),
    )
    expect(result.tags).toContain('missed_mate')
  })

  it('calls a losing capture a bad trade', () => {
    // Knight takes a pawn defended by a bishop.
    const result = tagMistake(
      mistake('4k3/8/8/8/4p3/5b2/8/3NK3 w - - 0 1', 'd1e3', 'Ne3', {}),
    )
    expect(result.tags).toEqual(['other'])
    const trade = tagMistake(
      mistake('4k3/8/8/8/4p3/2N2b2/8/4K3 w - - 0 1', 'c3e4', 'Nxe4', { replyLine: ['Bxe4'] }),
    )
    expect(trade.tags).toContain('hung_piece')
    expect(trade.facts).toMatchObject({ lost: { piece: 'n', square: 'e4', gain: 2 }, tradedDown: true })
  })

  it('finds material lost a few moves later in their line', () => {
    // 6...f6?? 7.Qh5+ g6 8.Nxg6 hxg6 9.Qxh8 Qe7+: a rook and pawn for a knight.
    const result = tagMistake(
      mistake('rnbqkb1r/ppp2ppp/8/3nN3/2B5/3P4/PPP2PPP/RNBQK2R b KQkq - 0 6', 'f7f6', 'f6', {
        replyLine: ['Qh5+', 'g6', 'Nxg6', 'hxg6', 'Qxh8', 'Qe7+'],
      }),
    )
    expect(result.tags).toContain('loses_material')
    expect(result.facts.lineLoss).toEqual({ amount: 3, line: ['Qh5+', 'g6', 'Nxg6', 'hxg6', 'Qxh8', 'Qe7+'] })
  })

  it('does not count a capture before its recapture', () => {
    // Their line takes a knight and I take back at once.
    const result = tagMistake(
      mistake('4k3/8/3p4/4n3/8/8/4R3/4K3 w - - 0 1', 'e1d1', 'Kd1', {
        replyLine: ['Nc4', 'Re4', 'Nb2+'],
      }),
    )
    expect(result.tags).toEqual(['other'])
  })

  it('finds a winning line it missed', () => {
    // Qa4+ checks and then takes the rook on b4.
    const result = tagMistake(
      mistake('4k3/8/8/8/1r6/8/8/3QK3 w - - 0 1', 'e1e2', 'Ke2', {
        bestLine: ['Qa4+', 'Kf7', 'Qxb4'],
      }),
    )
    expect(result.tags).toContain('missed_win')
    expect(result.facts.lineWin).toEqual({ amount: 5, line: ['Qa4+', 'Kf7', 'Qxb4'] })
  })

  it('falls back to "other"', () => {
    const result = tagMistake(mistake('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e1d1', 'Kd1', { bestLine: ['e4'] }))
    expect(result.tags).toEqual(['other'])
  })
})

function moveRecord(over: Partial<MoveRecord>): MoveRecord {
  return {
    gameUrl: 'g',
    ply: 1,
    san: 'Qd4',
    uci: 'd1d4',
    fenBefore: '4k3/8/8/4p3/8/8/8/3QK3 w - - 0 1',
    evalBefore: level,
    evalAfter: { cp: -900, mate: null },
    bestMove: 'e1e2',
    bestLine: ['Ke2', 'Kd7'],
    replyLine: ['exd4'],
    winBefore: 50,
    winAfter: 3,
    cost: 47,
    label: 'blunder',
    phase: 'middlegame',
    clockLeftMs: null,
    timeSpentMs: null,
    ...over,
  }
}

describe('explainMove', () => {
  it('explains a hung piece with the squares involved', () => {
    const move = moveRecord({})
    Object.assign(move, tagMistake(move))
    const e = explainMove(move)
    expect(e.title).toBe('Blunder: hung a piece')
    expect(e.lines[0]).toBe('Qd4 left your queen on d4 open to capture: exd4 wins it for nothing.')
    expect(e.lines).toContain('Your winning chances went from 50% to 3%.')
    expect(e.better).toBe('Better was Ke2 (Ke2 Kd7).')
    expect(e.tip).toMatch(/undefended/)
  })

  it('says nothing for good moves', () => {
    expect(explainMove(moveRecord({ label: 'good' }))).toEqual({
      title: 'Good move',
      lines: [],
      better: null,
      tip: null,
    })
  })

  it('explains an untagged mistake with the win% drop', () => {
    const e = explainMove(moveRecord({ tags: ['other'], facts: {}, label: 'mistake', winAfter: 38 }))
    expect(e.title).toBe('Mistake: positional or longer-range mistake')
    expect(e.lines).toEqual([
      'Qd4 lowered your winning chances from 50% to 38%, but no simple tactic explains it; compare it with the better line below.',
    ])
  })
})
