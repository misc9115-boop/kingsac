import type { GameRecord } from '../data/types'
import type { Book } from '../openings/book'
import { newItem } from './schedule'
import { SLOT_COLOR, type DrillLine, type PracticeItem, type Repertoire, type RepertoireLine, type RepertoireSlot } from './types'

export const SLOTS: RepertoireSlot[] = ['white', 'black_e4', 'black_d4']

// A line is suggested when I reached it in at least this many games.
export const MIN_LINE_GAMES = 2
export const MAX_LINES = 5

const SLOT_PREFIX: Record<RepertoireSlot, string> = { white: '1. ', black_e4: '1. e4 ', black_d4: '1. d4 ' }

// The slot a game belongs to, from its opening's moves; null for Black games
// after other first moves, and for games the opening list did not name.
export function slotOf(game: GameRecord): RepertoireSlot | null {
  const line = game.insights?.opening?.bookLine
  if (!line) return null
  if (game.myColor === 'white') return 'white'
  if (line === '1. e4' || line.startsWith(SLOT_PREFIX.black_e4)) return 'black_e4'
  if (line === '1. d4' || line.startsWith(SLOT_PREFIX.black_d4)) return 'black_d4'
  return null
}

export interface SuggestedLine extends RepertoireLine {
  games: number
  score: number // points per game for me: win 1, draw 0.5
}

export interface SlotSuggestion {
  slot: RepertoireSlot
  games: number // my analysed games in this slot
  lines: SuggestedLine[] // the named lines I reached most, at least MIN_LINE_GAMES each
}

// Suggests, per slot, the named lines my games reached most often. A line
// only counts once it has at least two moves, so "1. e4" alone is no line.
export function suggestRepertoire(games: GameRecord[]): SlotSuggestion[] {
  return SLOTS.map((slot) => {
    const mine = games.filter((g) => slotOf(g) === slot)
    const byLine = new Map<string, SuggestedLine>()
    for (const g of mine) {
      const o = g.insights!.opening!
      if (o.namedAt < 2) continue
      const line = byLine.get(o.bookLine) ?? { name: o.name, eco: o.eco, pgn: o.bookLine, games: 0, score: 0 }
      line.games++
      line.score += g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0
      byLine.set(o.bookLine, line)
    }
    const lines = [...byLine.values()]
      .filter((l) => l.games >= MIN_LINE_GAMES)
      .map((l) => ({ ...l, score: l.score / l.games }))
      .sort((a, b) => b.games - a.games || b.score - a.score)
      .slice(0, MAX_LINES)
    return { slot, games: mine.length, lines }
  })
}

// Named lines from the opening list for a slot, matching a search, shortest
// (most general) first.
export function lineOptions(book: Book, slot: RepertoireSlot, query: string, limit = 20): RepertoireLine[] {
  const q = query.trim().toLowerCase()
  const out: RepertoireLine[] = []
  for (const [eco, name, pgn] of Object.values(book.named)) {
    if (!pgn.startsWith(SLOT_PREFIX[slot]) || pgn === '1. e4' || pgn === '1. d4') continue
    if (q && !name.toLowerCase().includes(q) && !pgn.toLowerCase().includes(q)) continue
    out.push({ name, eco, pgn })
  }
  return out.sort((a, b) => a.pgn.length - b.pgn.length || a.name.localeCompare(b.name)).slice(0, limit)
}

export function pgnMoves(pgn: string): string[] {
  return pgn.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t))
}

export function lineKey(slot: RepertoireSlot, pgn: string): string {
  return `line:${slot}:${pgn}`
}

export function drillLine(slot: RepertoireSlot, line: RepertoireLine): DrillLine {
  return { slot, name: line.name, eco: line.eco, moves: pgnMoves(line.pgn) }
}

// Practice items for the lines in my repertoire: new lines are added, lines no
// longer in it are listed for removal; progress on the rest is kept.
export function syncLineItems(
  repertoire: Repertoire,
  existing: PracticeItem[],
  now: Date,
): { add: PracticeItem[]; remove: string[] } {
  const wanted = new Map<string, PracticeItem>()
  for (const slot of SLOTS) {
    for (const line of repertoire[slot] ?? []) {
      const key = lineKey(slot, line.pgn)
      wanted.set(key, newItem({ key, kind: 'line', line: drillLine(slot, line) }, new Date(now.getTime() + wanted.size)))
    }
  }
  const have = new Set(existing.filter((i) => i.kind === 'line').map((i) => i.key))
  return {
    add: [...wanted.values()].filter((i) => !have.has(i.key)),
    remove: [...have].filter((k) => !wanted.has(k)),
  }
}

export function myColor(slot: RepertoireSlot) {
  return SLOT_COLOR[slot]
}
