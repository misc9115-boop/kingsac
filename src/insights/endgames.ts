import type { GameRecord, MoveRecord, TacticTag } from '../data/types'

// "Clearly winning", as in the design doc: +3 or better.
export const WINNING_CP = 300
// "About equal" when the endgame starts.
export const EQUAL_CP = 100

export interface GameRef {
  url: string
  oppName: string
  endTime: string
}

export interface EndgameStats {
  analysed: number
  reachedEndgame: number
  // I was +3 or better at some point (after the first 10 half-moves) and did not win.
  failedConversions: GameRef[]
  wonFromWinning: number // games where I was +3 and won
  // I was -3 or worse at some point and still drew or won.
  saves: GameRef[]
  // The endgame started about equal and I lost.
  lostEqualEndgames: GameRef[]
  endgameMistakes: number // mistakes and blunders in the endgame phase
  endgameMovesPlayed: number
  topEndgameTags: { tag: TacticTag; count: number }[]
  // Captures that traded into a lost king-and-pawn ending.
  badPawnEndingTrades: { game: GameRef; ply: number }[]
}

const ref = (g: GameRecord): GameRef => ({ url: g.url, oppName: g.oppName, endTime: g.endTime })

export function endgameStats(games: GameRecord[], moves: MoveRecord[]): EndgameStats {
  const analysed = games.filter((g) => g.insights)
  const withScore = analysed.filter((g) => g.insights?.bestCp != null)
  const winning = withScore.filter((g) => (g.insights?.bestCp ?? 0) >= WINNING_CP)
  const losing = withScore.filter((g) => (g.insights?.worstCp ?? 0) <= -WINNING_CP)
  const endgames = analysed.filter((g) => g.insights?.endgameAt != null)
  const urls = new Set(analysed.map((g) => g.url))
  const endgameMoves = moves.filter((m) => m.phase === 'endgame' && urls.has(m.gameUrl))
  const endgameErrors = endgameMoves.filter((m) => m.label === 'mistake' || m.label === 'blunder')
  const tagCounts = new Map<TacticTag, number>()
  for (const m of endgameErrors) for (const t of m.tags ?? []) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)

  return {
    analysed: analysed.length,
    reachedEndgame: endgames.length,
    failedConversions: winning.filter((g) => g.result !== 'win').map(ref),
    wonFromWinning: winning.filter((g) => g.result === 'win').length,
    saves: losing.filter((g) => g.result !== 'loss').map(ref),
    lostEqualEndgames: endgames
      .filter((g) => Math.abs(g.insights?.endgameCp ?? Infinity) <= EQUAL_CP && g.result === 'loss')
      .map(ref),
    endgameMistakes: endgameErrors.length,
    endgameMovesPlayed: endgameMoves.length,
    topEndgameTags: [...tagCounts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
    badPawnEndingTrades: analysed.flatMap((g) =>
      (g.insights?.badPawnEndingTrades ?? []).map((ply) => ({ game: ref(g), ply })),
    ),
  }
}
