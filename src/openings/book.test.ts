import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { epd, familyOf, loadBook, matchOpening } from './book'

function fensOf(sans: string[]): string[] {
  const chess = new Chess()
  const fens = [chess.fen()]
  for (const san of sans) {
    chess.move(san)
    fens.push(chess.fen())
  }
  return fens
}

describe('opening book', () => {
  it('holds the Lichess dataset', async () => {
    const book = await loadBook()
    expect(Object.keys(book.named).length).toBe(3865)
    expect(book.between.size).toBe(4117)
    const italian = book.named[epd(fensOf(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']).at(-1)!)]
    expect(italian[1]).toBe('Italian Game')
  })

  it('names a game by its last named position and finds where it left the book', async () => {
    const book = await loadBook()
    // Two Knights Defense, then White leaves the book with 4.a3.
    const fens = fensOf(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'a3', 'h6'])
    const match = matchOpening(book, fens, 'black')
    expect(match).toMatchObject({
      name: 'Italian Game: Two Knights Defense',
      family: 'Italian Game',
      namedAt: 6,
      leftBookAt: 7,
      leftBookByMe: false,
    })
  })

  it('says when my move left the book', async () => {
    const book = await loadBook()
    const match = matchOpening(book, fensOf(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'a3']), 'white')
    expect(match?.leftBookByMe).toBe(true)
  })

  it('counts positions on the way to a named line as book', async () => {
    const book = await loadBook()
    // 1.e4 d5 2.exd5 is not named itself; the named lines go on with 2...Qxd5
    // or 2...Nf6. Found when a real Scandinavian was said to leave the book at 2.exd5.
    const match = matchOpening(book, fensOf(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'h4']), 'white')
    expect(match).toMatchObject({ family: 'Scandinavian Defense', leftBookAt: 7, leftBookByMe: true })
  })

  it('splits the family from the variation', () => {
    expect(familyOf('Sicilian Defense: Najdorf Variation, English Attack')).toBe('Sicilian Defense')
    expect(familyOf('Amar Opening')).toBe('Amar Opening')
  })
})
