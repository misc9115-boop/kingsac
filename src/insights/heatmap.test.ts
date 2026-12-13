import { describe, expect, it } from 'vitest'
import type { MoveRecord } from '../data/types'
import { lostSquares, topSquares } from './heatmap'

function move(label: MoveRecord['label'], square?: string): MoveRecord {
  return {
    label,
    facts: square ? { lost: { piece: 'n', square, gain: 3 } } : undefined,
  } as unknown as MoveRecord
}

describe('lostSquares', () => {
  it('counts the squares where mistakes and blunders left a piece to be taken', () => {
    const counts = lostSquares([
      move('blunder', 'e4'),
      move('mistake', 'e4'),
      move('mistake', 'f7'),
      move('inaccuracy', 'd5'),
      move('good', 'd5'),
      move('blunder'),
    ])
    expect([...counts.entries()].sort()).toEqual([
      ['e4', 2],
      ['f7', 1],
    ])
  })

  it('orders the top squares by count, then by name', () => {
    const counts = new Map([
      ['f7', 1],
      ['e4', 3],
      ['c3', 1],
      ['d5', 2],
    ])
    expect(topSquares(counts, 3)).toEqual([
      { square: 'e4', count: 3 },
      { square: 'd5', count: 2 },
      { square: 'c3', count: 1 },
    ])
  })
})
