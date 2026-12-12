import { describe, expect, it } from 'vitest'
import { gameAccuracy, labelMove, moveAccuracy, negate, winPercent, winPercentFromCp } from './winPercent'

describe('winPercent', () => {
  it('follows the Lichess curve', () => {
    expect(winPercentFromCp(0)).toBe(50)
    expect(winPercentFromCp(100)).toBeCloseTo(59.10, 2)
    expect(winPercentFromCp(-100)).toBeCloseTo(40.90, 2)
  })

  it('caps centipawns at 1000', () => {
    expect(winPercentFromCp(5000)).toBe(winPercentFromCp(1000))
    expect(winPercentFromCp(1000)).toBeCloseTo(97.54, 2)
  })

  it('treats a forced mate like +-1000', () => {
    expect(winPercent({ cp: null, mate: 3 })).toBe(winPercentFromCp(1000))
    expect(winPercent({ cp: null, mate: -1 })).toBe(winPercentFromCp(-1000))
  })

  it('negates scores', () => {
    expect(negate({ cp: 40, mate: null })).toEqual({ cp: -40, mate: null })
    expect(negate({ cp: null, mate: 2 })).toEqual({ cp: null, mate: -2 })
  })
})

describe('labelMove', () => {
  it('uses drops of 5, 10 and 15 win% points', () => {
    expect(labelMove(0, true)).toBe('best')
    expect(labelMove(4.9, false)).toBe('good')
    expect(labelMove(5, false)).toBe('inaccuracy')
    expect(labelMove(10, false)).toBe('mistake')
    expect(labelMove(15, false)).toBe('blunder')
  })

  it('calls the engine move best even if the score dropped', () => {
    expect(labelMove(20, true)).toBe('best')
  })
})

describe('moveAccuracy', () => {
  it('is 100 when the move did not lose anything', () => {
    expect(moveAccuracy(50, 50)).toBe(100)
    expect(moveAccuracy(50, 60)).toBe(100)
  })

  it('falls as the drop grows', () => {
    expect(moveAccuracy(50, 40)).toBeCloseTo(64.58, 2)
    expect(moveAccuracy(50, 0)).toBeCloseTo(9.53, 2)
  })
})

describe('gameAccuracy', () => {
  it('is 100 for a side that never lost ground', () => {
    expect(gameAccuracy([50, 50, 40], 'white')).toBe(100)
    expect(gameAccuracy([50, 50, 40], 'black')).toBe(100)
  })

  it('weights moves by how much the position was swinging', () => {
    // White: a perfect move (window std 0 -> weight 0.5), then a drop from
    // 50 to 40 (std 5 -> weight 5). Weighted mean 67.80, harmonic 78.48.
    expect(gameAccuracy([50, 50, 50, 40, 40], 'white')).toBeCloseTo(73.14, 2)
  })

  it('works out whose move it is when Black starts', () => {
    // Black moves first and drops from White's 50 to 60.
    expect(gameAccuracy([50, 60], 'black', false)).toBeCloseTo(64.58, 2)
    expect(gameAccuracy([50, 60], 'white', false)).toBeNull()
  })

  it('needs at least one move', () => {
    expect(gameAccuracy([50], 'white')).toBeNull()
  })
})
