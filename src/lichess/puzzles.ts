import { Chess } from 'chess.js'
import type { TacticTag } from '../data/types'
import { newItem } from '../practice/schedule'
import type { PracticeItem, Puzzle } from '../practice/types'
import { LICHESS } from './oauth'

// Lichess puzzles by theme, from GET /api/puzzle/batch/{angle} (lichess-org/api,
// checked December 2026). It needs no sign-in; anonymous difficulty is
// relative to a 1500 puzzle rating, so "easiest" suits a beginner. Theme keys
// are Lichess's (lila translation/source/puzzleTheme.xml).

export const PUZZLE_THEME: Partial<Record<TacticTag, string>> = {
  hung_piece: 'hangingPiece',
  missed_material: 'hangingPiece',
  allowed_fork: 'fork',
  missed_fork: 'fork',
  allowed_pin: 'pin',
  missed_pin: 'pin',
  allowed_skewer: 'skewer',
  missed_skewer: 'skewer',
  back_rank: 'backRankMate',
  allowed_mate: 'mateIn2',
  missed_mate: 'mateIn2',
}

export const THEME_TITLE: Record<string, string> = {
  hangingPiece: 'Hanging pieces',
  fork: 'Forks',
  pin: 'Pins',
  skewer: 'Skewers',
  backRankMate: 'Back-rank mates',
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  pawnEndgame: 'Pawn endgames',
  mix: 'Mixed',
}

interface ApiPuzzle {
  game: { id: string; pgn: string }
  puzzle: { id: string; rating: number; solution: string[]; themes: string[]; fen?: string; lastMove?: string }
}

export class PuzzleFetchError extends Error {}

// The position to solve: the game's moves played out. Checked against the
// puzzle's own FEN and last move when Lichess sends them.
export function toPuzzle(api: ApiPuzzle): Puzzle {
  const chess = new Chess()
  let last: string | null = null
  for (const san of api.game.pgn.trim().split(/\s+/)) {
    const m = chess.move(san)
    last = m.from + m.to + (m.promotion ?? '')
  }
  const fen = chess.fen()
  if (api.puzzle.fen && api.puzzle.fen.split(' ')[0] !== fen.split(' ')[0]) {
    throw new PuzzleFetchError(`Puzzle ${api.puzzle.id}: the game does not reach the puzzle position.`)
  }
  if (api.puzzle.lastMove && last !== api.puzzle.lastMove) {
    throw new PuzzleFetchError(`Puzzle ${api.puzzle.id}: unexpected last move.`)
  }
  return { fen, lastMove: last, solution: api.puzzle.solution, themes: api.puzzle.themes, rating: api.puzzle.rating }
}

export async function fetchPuzzles(
  theme: string,
  now: Date,
  {
    fetch: doFetch = (...args: Parameters<typeof fetch>) => fetch(...args),
    nb = 10,
  }: { fetch?: typeof fetch; nb?: number } = {},
): Promise<PracticeItem[]> {
  const url = `${LICHESS}/api/puzzle/batch/${encodeURIComponent(theme)}?nb=${nb}&difficulty=easiest`
  const response = await doFetch(url, { headers: { Accept: 'application/json' } }).catch(() => {
    throw new PuzzleFetchError('Could not reach Lichess. Check the connection and try again.')
  })
  if (response.status === 429) throw new PuzzleFetchError('Lichess is busy; try again in a minute.')
  if (!response.ok) throw new PuzzleFetchError(`Lichess answered HTTP ${response.status}.`)
  const body = (await response.json()) as { puzzles: ApiPuzzle[] }
  const items: PracticeItem[] = []
  for (const p of body.puzzles) {
    try {
      items.push(newItem({ key: `lichess:${p.puzzle.id}`, kind: 'lichess', puzzle: toPuzzle(p) }, new Date(now.getTime() + items.length)))
    } catch {
      // Skip a puzzle we cannot set up rather than fail the batch.
    }
  }
  return items
}

// Themes to practise, from my most common tactic tags.
export function themesFor(tagCounts: Map<TacticTag, number>): { theme: string; count: number }[] {
  const byTheme = new Map<string, number>()
  for (const [tag, count] of tagCounts) {
    const theme = PUZZLE_THEME[tag]
    if (theme) byTheme.set(theme, (byTheme.get(theme) ?? 0) + count)
  }
  return [...byTheme].map(([theme, count]) => ({ theme, count })).sort((a, b) => b.count - a.count)
}
