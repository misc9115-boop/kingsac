import type { Color, GameRecord, MoveRecord, PrincipleFlag } from '../data/types'

export interface Record3 {
  wins: number
  draws: number
  losses: number
}

export interface FirstMistake {
  ply: number
  san: string
  count: number
  example: string // a game URL where it happened
}

export interface OpeningRow extends Record3 {
  key: string // family or full name
  color: Color
  games: number
  // Average win% I gave away per move while still in the opening phase.
  avgOpeningCost: number | null
  // Average number of half-moves played before the game left the book.
  avgBookPlies: number | null
  // Share of games where my move was the one that left the book.
  leftBookByMeShare: number | null
  // My most frequent first mistake or blunder in the opening phase.
  commonFirstMistake: FirstMistake | null
  // The move of mine that most often took the game out of the book.
  commonExit: (FirstMistake & { fenBefore: string; label: MoveRecord['label'] }) | null
  variations: OpeningRow[] // only filled for families
}

function emptyRow(key: string, color: Color): OpeningRow {
  return {
    key,
    color,
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    avgOpeningCost: null,
    avgBookPlies: null,
    leftBookByMeShare: null,
    commonFirstMistake: null,
    commonExit: null,
    variations: [],
  }
}

const mean = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

function summarise(row: OpeningRow, games: GameRecord[], movesByGame: Map<string, MoveRecord[]>) {
  row.games = games.length
  for (const g of games) {
    if (g.result === 'win') row.wins++
    else if (g.result === 'draw') row.draws++
    else row.losses++
  }
  const costs: number[] = []
  const mistakes = new Map<string, FirstMistake>()
  const exits = new Map<string, NonNullable<OpeningRow['commonExit']>>()
  for (const g of games) {
    const moves = movesByGame.get(g.url) ?? []
    const opening = moves.filter((m) => m.phase === 'opening')
    costs.push(...opening.map((m) => m.cost))
    const first = opening.find((m) => m.label === 'mistake' || m.label === 'blunder')
    if (first) {
      const id = `${first.ply} ${first.san}`
      const seen = mistakes.get(id)
      if (seen) seen.count++
      else mistakes.set(id, { ply: first.ply, san: first.san, count: 1, example: g.url })
    }
    const o = g.insights?.opening
    const exit = o?.leftBookByMe ? moves.find((m) => m.ply === o.leftBookAt) : undefined
    if (exit) {
      const id = `${exit.ply} ${exit.san}`
      const seen = exits.get(id)
      if (seen) seen.count++
      else exits.set(id, { ply: exit.ply, san: exit.san, count: 1, example: g.url, fenBefore: exit.fenBefore, label: exit.label })
    }
  }
  row.avgOpeningCost = mean(costs)
  const left = games.map((g) => g.insights?.opening).filter((o) => o != null)
  // Half-moves played while still in the book.
  row.avgBookPlies = mean(left.map((o) => (o.leftBookAt !== null ? o.leftBookAt - 1 : o.namedAt)))
  const leftKnown = left.filter((o) => o.leftBookByMe !== null)
  row.leftBookByMeShare =
    leftKnown.length > 0 ? leftKnown.filter((o) => o.leftBookByMe).length / leftKnown.length : null
  // Only call it a pattern if it happened more than once.
  const top = [...mistakes.values()].sort((a, b) => b.count - a.count)[0]
  row.commonFirstMistake = top && top.count >= 2 ? top : null
  row.commonExit = [...exits.values()].sort((a, b) => b.count - a.count)[0] ?? null
}

// Groups analysed games by opening family and variation, per colour.
// Games without an opening match are grouped under "Other openings".
export function openingStats(games: GameRecord[], moves: MoveRecord[]): OpeningRow[] {
  const movesByGame = new Map<string, MoveRecord[]>()
  for (const m of moves) {
    const list = movesByGame.get(m.gameUrl)
    if (list) list.push(m)
    else movesByGame.set(m.gameUrl, [m])
  }
  const analysed = games.filter((g) => g.insights)
  const groups = new Map<string, { color: Color; family: string; games: GameRecord[] }>()
  for (const g of analysed) {
    const family = g.insights?.opening?.family ?? 'Other openings'
    const id = `${g.myColor}|${family}`
    const group = groups.get(id) ?? { color: g.myColor, family, games: [] }
    group.games.push(g)
    groups.set(id, group)
  }
  const rows: OpeningRow[] = []
  for (const { color, family, games: familyGames } of groups.values()) {
    const row = emptyRow(family, color)
    summarise(row, familyGames, movesByGame)
    const byName = new Map<string, GameRecord[]>()
    for (const g of familyGames) {
      const name = g.insights?.opening?.name ?? family
      byName.set(name, [...(byName.get(name) ?? []), g])
    }
    row.variations = [...byName.entries()]
      .map(([name, list]) => {
        const v = emptyRow(name, color)
        summarise(v, list, movesByGame)
        return v
      })
      .sort((a, b) => b.games - a.games)
    rows.push(row)
  }
  return rows.sort((a, b) => b.games - a.games)
}

export const PRINCIPLE_TEXT: Record<PrincipleFlag, { title: string; tip: string }> = {
  early_queen: {
    title: 'Queen out early',
    tip: 'Your queen moved in your first four moves. Develop knights and bishops first; an early queen gets chased and you lose time.',
  },
  same_piece_twice: {
    title: 'Same piece moved twice',
    tip: 'A piece moved twice in your first eight moves without capturing or checking. In the opening, bring a new piece out with each move.',
  },
  no_castle: {
    title: 'Did not castle',
    tip: 'You had not castled after ten moves. Castle early to keep your king safe and connect your rooks.',
  },
  undeveloped: {
    title: 'Pieces left at home',
    tip: 'Two or more of your knights and bishops were still on their starting squares after ten moves.',
  },
  pawn_grab: {
    title: 'Pawn grabbing with the queen',
    tip: 'Your queen took a pawn early while two or more minor pieces were still at home. The pawn is rarely worth the lost time.',
  },
}

export interface PrincipleCount {
  flag: PrincipleFlag
  games: number
  share: number // of analysed games
  lossShare: number | null // how often I lost those games
}

export function principleStats(games: GameRecord[]): PrincipleCount[] {
  const analysed = games.filter((g) => g.insights)
  const flags = Object.keys(PRINCIPLE_TEXT) as PrincipleFlag[]
  return flags
    .map((flag) => {
      const hit = analysed.filter((g) => g.insights?.principles.includes(flag))
      return {
        flag,
        games: hit.length,
        share: analysed.length > 0 ? hit.length / analysed.length : 0,
        lossShare: hit.length > 0 ? hit.filter((g) => g.result === 'loss').length / hit.length : null,
      }
    })
    .sort((a, b) => b.games - a.games)
}
