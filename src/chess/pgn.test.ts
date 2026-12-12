import { describe, expect, it } from 'vitest'
import { SAMPLE_PGN } from '../test/fakes'
import { extractClocks, parseGamePgn } from './pgn'

describe('extractClocks', () => {
  it('reads h:mm:ss with and without tenths, as chess.com writes them', () => {
    expect(extractClocks('{[%clk 0:02:59.3]} {[%clk 0:02:54]}')).toEqual([179300, 174000])
  })

  it('reads daily clocks above 24 hours', () => {
    expect(extractClocks('{[%clk 71:59:59.9]}')).toEqual([259199900])
  })
})

describe('parseGamePgn', () => {
  const game = parseGamePgn(SAMPLE_PGN)

  it('returns every half-move with colour, SAN and positions', () => {
    expect(game.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'])
    expect(game.moves[0]).toMatchObject({
      ply: 1,
      color: 'white',
      fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    })
    expect(game.moves[1].color).toBe('black')
    expect(game.moves[1].fenBefore).toBe(game.moves[0].fenAfter)
  })

  it('attaches the clock left after each move', () => {
    expect(game.moves.map((m) => m.clockMs)).toEqual([
      179300, 179200, 176800, 179100, 175900, 174000, 175100,
    ])
  })

  it('reads the opening headers', () => {
    expect(game.headers.ECO).toBe('C50')
    expect(game.headers.ECOUrl).toBe('https://www.chess.com/openings/Italian-Game')
  })

  it('leaves clocks empty when they do not line up with the moves', () => {
    const noClocks = SAMPLE_PGN.replace(/\{\[%clk [^\]]+\]\}/g, '')
    expect(parseGamePgn(noClocks).moves.every((m) => m.clockMs === null)).toBe(true)
  })

  it('rejects an illegal move list', () => {
    expect(() => parseGamePgn('1. e4 e5 2. Ke4')).toThrow()
  })
})
