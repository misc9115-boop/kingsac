import { describe, expect, it } from 'vitest'
import { boardFromFen, divide, phaseAt } from './phase'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
// Both sides have castled and moved queen and minor pieces off the back
// rank, leaving 3 pieces on it.
const DEVELOPED = 'r4rk1/ppp1qppp/2nbbn2/3pp3/3PP3/2NBBN2/PPP1QPPP/R4RK1 w - - 0 9'
// Castled with the queen at home: 4 pieces on each back rank, 14 majors and
// minors. Lichess's rule still calls this the opening.
const CASTLED = 'r2q1rk1/ppp2ppp/2nbbn2/3pp3/3PP3/2NBBN2/PPP2PPP/R2Q1RK1 w - - 0 8'
// Rooks and one knight each: 6 majors and minors.
const ENDGAME = '2r2rk1/5ppp/4n3/8/8/4N3/5PPP/2R2RK1 w - - 0 30'

describe('boardFromFen', () => {
  it('places pieces by rank and file', () => {
    const board = boardFromFen(START)
    expect(board.squares[0][4]).toEqual({ color: 'w', type: 'k' })
    expect(board.squares[7][3]).toEqual({ color: 'b', type: 'q' })
    expect(board.squares[3][3]).toBeNull()
  })
})

describe('divide', () => {
  it('keeps a game in the opening while the back ranks are full', () => {
    const division = divide([START, START])
    expect(division).toEqual({ middle: null, end: null })
    expect(phaseAt(division, 1)).toBe('opening')
  })

  it('keeps a castled position with the queens at home in the opening', () => {
    expect(divide([START, CASTLED])).toEqual({ middle: null, end: null })
  })

  it('starts the middlegame when the back rank thins out', () => {
    const division = divide([START, START, DEVELOPED, DEVELOPED])
    expect(division).toEqual({ middle: 2, end: null })
    expect(phaseAt(division, 1)).toBe('opening')
    expect(phaseAt(division, 3)).toBe('middlegame')
  })

  it('starts the endgame at 6 or fewer pieces', () => {
    const division = divide([START, DEVELOPED, ENDGAME])
    expect(division).toEqual({ middle: 1, end: 2 })
    expect(phaseAt(division, 2)).toBe('endgame')
  })
})
