// Opening positions from Lichess's chess-openings dataset (CC0), built by
// scripts/build-openings.mjs. Positions are EPDs (FEN without the move
// counters). It is about 930 KB (125 KB gzipped), so it loads on demand.

export interface Book {
  named: Record<string, [eco: string, name: string, pgn: string]> // where each line ends
  between: Set<string> // other positions along the lines
}

let cached: Promise<Book> | null = null

export function loadBook(): Promise<Book> {
  cached ??= import('./openings.json').then((m) => {
    const data = m.default as unknown as { named: Book['named']; between: string[] }
    return { named: data.named, between: new Set(data.between) }
  })
  return cached
}

export function inBook(book: Book, fen: string): boolean {
  const key = epd(fen)
  return key in book.named || book.between.has(key)
}

export function epd(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ')
}

export interface OpeningMatch {
  eco: string
  name: string // e.g. "Italian Game: Two Knights Defense"
  family: string // the part before the colon, e.g. "Italian Game"
  bookLine: string // the dataset's moves for the named position
  namedAt: number // position index (plies played) of the named position
  // Position index of the first position not in the book, and whether my
  // move got there. Null when the game never left the book.
  leftBookAt: number | null
  leftBookByMe: boolean | null
}

export function familyOf(name: string): string {
  return name.split(':')[0].trim()
}

// The longest named line in the dataset is 36 half-moves (December 2026).
const OPENING_PLIES = 40

// As the dataset suggests: the last named position the game reached.
// fens[i] is the position after i half-moves; myColor says who left the book,
// that is, played the first move that is on none of the dataset's lines.
export function matchOpening(book: Book, fens: string[], myColor: 'white' | 'black'): OpeningMatch | null {
  let named = -1
  for (let i = 0; i < Math.min(fens.length, OPENING_PLIES + 1); i++) if (epd(fens[i]) in book.named) named = i
  if (named === -1) return null
  const [eco, name, bookLine] = book.named[epd(fens[named])]
  let leftBookAt: number | null = null
  for (let i = 1; i < fens.length; i++) {
    if (!inBook(book, fens[i])) {
      leftBookAt = i
      break
    }
  }
  // The move into position i is ply i; White plays odd plies.
  const leftBookByMe = leftBookAt === null ? null : (leftBookAt % 2 === 1) === (myColor === 'white')
  return { eco, name, family: familyOf(name), bookLine, namedAt: named, leftBookAt, leftBookByMe }
}
