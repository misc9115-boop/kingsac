import { Chess } from 'chess.js'
import { describe, expect, it, vi } from 'vitest'
import { fetchPuzzles, PuzzleFetchError, themesFor, toPuzzle } from './puzzles'

// The two example puzzles from Lichess's API documentation (lichess-org/api,
// doc/specs/examples, December 2026), trimmed to the fields we read.
const NEXT_EXAMPLE = {
  game: {
    id: 'Mn1kCgRs',
    pgn: 'd4 Nf6 c4 g6 b3 Bg7 Bb2 O-O Nf3 d6 h3 Nbd7 Nbd2 b6 e3 Bb7 Be2 Rb8 O-O Nh5 d5 Bxb2 Rb1 Bg7 g4 Nhf6 Ng5 h6 Nge4 Nxe4 Nxe4 Nf6 Ng3 e6 e4 exd5 exd5 Re8 h4 c5 g5 hxg5 hxg5 Nd7 f4 Bd4+ Kg2 Kg7 Rh1 Rh8 Nh5+ gxh5 Bxh5 Nf8 Qg4 Ng6 Bxg6 Rxh1 Rxh1 fxg6 Qh3 Qg8',
  },
  puzzle: {
    id: 'BTkoS',
    rating: 1716,
    solution: ['h3d7', 'g8f7', 'h1h7', 'g7h7', 'd7f7'],
    themes: ['deflection', 'clearance', 'endgame', 'advantage', 'attraction', 'long', 'pin'],
    fen: '1r4q1/pb4k1/1p1p2p1/2pP2P1/2Pb1P2/1P5Q/P5K1/7R w - - 1 1',
    lastMove: 'd8g8',
  },
}
const BATCH_EXAMPLE = {
  game: {
    id: 'FIF9BikS',
    pgn: 'e4 d6 Nf3 Nf6 Nc3 g6 d4 Bg7 Bg5 h6 Bxf6 exf6 Bc4 O-O Qd2 g5 h4 g4 Nh2 Nc6 d5 Ne5 Be2 h5 f4 Ng6 f5 Ne5 O-O-O Kh7 Kb1 Bh6 Qe1 a5 Nxg4 Nxg4 Bxg4 hxg4 Qe2 Rg8 Rd3 Rg7 Rg3 Qg8 Nd1 b6 Nf2 Ba6 c4 Bf4 Nxg4 Rxg4',
  },
  puzzle: { id: '8fcPS', rating: 1080, solution: ['g3g4', 'g8h8', 'g4f4'], themes: ['middlegame', 'fork', 'short', 'crushing'] },
}

describe('Lichess puzzles', () => {
  it('sets up the position from the game and checks it against the puzzle', () => {
    const p = toPuzzle(NEXT_EXAMPLE)
    expect(p.fen.split(' ')[0]).toBe(NEXT_EXAMPLE.puzzle.fen.split(' ')[0])
    expect(p.lastMove).toBe('d8g8')
    expect(p).toMatchObject({ rating: 1716, solution: NEXT_EXAMPLE.puzzle.solution })
    // The whole solution is legal from there.
    const chess = new Chess(p.fen)
    for (const uci of p.solution) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) })
  })

  it('refuses a puzzle whose game does not reach its position', () => {
    expect(() => toPuzzle({ ...NEXT_EXAMPLE, puzzle: { ...NEXT_EXAMPLE.puzzle, lastMove: 'a1a2' } })).toThrow(PuzzleFetchError)
  })

  it('fetches easy puzzles by theme without signing in', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ puzzles: [BATCH_EXAMPLE, NEXT_EXAMPLE] })))
    const items = await fetchPuzzles('fork', new Date('2026-12-13T12:00:00Z'), { fetch })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://lichess.org/api/puzzle/batch/fork?nb=10&difficulty=easiest')
    expect(init.headers).not.toHaveProperty('Authorization')
    expect(items.map((i) => i.key)).toEqual(['lichess:8fcPS', 'lichess:BTkoS'])
    expect(items[0].puzzle?.lastMove).toBe('g7g4') // ...Rg7, later ...Rxg4
  })

  it('reports Lichess errors', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 429 }))
    await expect(fetchPuzzles('fork', new Date(), { fetch })).rejects.toThrow('try again in a minute')
    const offline = vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(fetchPuzzles('fork', new Date(), { fetch: offline })).rejects.toThrow('Could not reach Lichess.')
  })

  it('picks themes from my most common mistakes', () => {
    const themes = themesFor(
      new Map([
        ['hung_piece', 5],
        ['missed_material', 2],
        ['allowed_fork', 3],
        ['other', 9],
      ]),
    )
    expect(themes).toEqual([
      { theme: 'hangingPiece', count: 7 },
      { theme: 'fork', count: 3 },
    ])
  })
})
