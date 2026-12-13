import { describe, expect, it } from 'vitest'
import { parseGamePgn } from '../chess/pgn'
import { minorsAtHome, myCp, principleFlags } from './gameInsights'

function movesOf(pgn: string) {
  return parseGamePgn(pgn).moves
}

describe('principleFlags', () => {
  it('flags an early queen, a piece moved twice and a queen pawn grab', () => {
    // White: Qh5 on move 2, the queen moves again, takes a pawn with minors at home.
    const moves = movesOf('1. e4 e5 2. Qh5 Nc6 3. Qf3 Nf6 4. Qxf6 gxf6 *')
    expect(principleFlags(moves, 'white')).toEqual(['early_queen', 'same_piece_twice'])
    const grab = movesOf('1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Qxa2 *')
    expect(principleFlags(grab, 'black')).toContain('pawn_grab')
  })

  it('flags not castling and pieces left at home after ten moves', () => {
    const moves = movesOf(
      '1. a3 a6 2. a4 a5 3. h3 h6 4. h4 h5 5. b3 b6 6. b4 axb4 7. g3 g6 8. g4 hxg4 9. c3 c6 10. c4 c5 *',
    )
    expect(principleFlags(moves, 'white')).toEqual(['no_castle', 'undeveloped'])
  })

  it('stays quiet for a sound opening', () => {
    const moves = movesOf(
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 a6 8. Nbd2 Ba7 9. Nf1 h6 10. Ng3 Re8 *',
    )
    // Nf1 (move 9) moves the knight again, but after the first eight moves.
    expect(principleFlags(moves, 'white')).toEqual([])
  })
})

describe('helpers', () => {
  it('counts minor pieces at home', () => {
    expect(minorsAtHome('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'white')).toBe(4)
    expect(minorsAtHome('r1bqkb1r/pppppppp/2n2n2/8/8/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 0 1', 'black')).toBe(2)
  })

  it('turns scores into my centipawns', () => {
    expect(myCp({ cp: 120, mate: null }, 'black')).toBe(-120)
    expect(myCp({ cp: null, mate: 3 }, 'white')).toBe(10000)
    expect(myCp({ cp: 100000, mate: null }, 'white')).toBe(10000)
  })
})
