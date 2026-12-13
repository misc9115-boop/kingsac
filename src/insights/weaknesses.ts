import { primaryTag } from '../analysis/explain'
import type { GameRecord, MoveRecord, TacticTag } from '../data/types'

// My mistakes and blunders grouped by what went wrong (the explanation's main
// tag), ranked by the winning chances they cost.
export type WeaknessGroup = 'hanging' | 'missed' | 'walked_into' | 'mates' | 'positional'

export const GROUP_OF: Record<TacticTag, WeaknessGroup> = {
  hung_piece: 'hanging',
  loses_material: 'hanging',
  missed_material: 'missed',
  missed_win: 'missed',
  missed_fork: 'missed',
  missed_pin: 'missed',
  missed_skewer: 'missed',
  allowed_fork: 'walked_into',
  allowed_pin: 'walked_into',
  allowed_skewer: 'walked_into',
  allowed_mate: 'mates',
  missed_mate: 'mates',
  back_rank: 'mates',
  other: 'positional',
}

export const GROUP_TEXT: Record<WeaknessGroup, { title: string; tip: string; tipId: string }> = {
  hanging: {
    title: 'Leaving pieces unprotected',
    tip: 'Before each move, check which of your pieces the opponent can take next and whether they are defended.',
    tipId: 'hanging-pieces',
  },
  missed: {
    title: 'Missing chances to win material',
    tip: 'Each move, look at every check, capture and threat you have before anything else.',
    tipId: 'checks-captures-threats',
  },
  walked_into: {
    title: 'Walking into forks, pins and skewers',
    tip: 'Watch for knight jumps onto two of your pieces, and for your king or queen lined up behind another piece.',
    tipId: 'forks-pins-skewers',
  },
  mates: {
    title: 'Checkmates missed or allowed',
    tip: 'Keep an escape square for your king, and look for checks that could end the game, yours and theirs.',
    tipId: 'king-safety',
  },
  positional: {
    title: 'Longer-range mistakes',
    tip: 'When nothing is under attack, improve your worst-placed piece and ask what your opponent wants to do.',
    tipId: 'plans',
  },
}

export interface Weakness {
  group: WeaknessGroup
  count: number // mistakes and blunders
  blunders: number
  costPerGame: number // win% points lost per analysed game
  worst: MoveRecord // the costliest example
}

export function rankWeaknesses(games: GameRecord[], moves: MoveRecord[]): Weakness[] {
  if (games.length === 0) return []
  const urls = new Set(games.map((g) => g.url))
  const byGroup = new Map<WeaknessGroup, Weakness>()
  for (const m of moves) {
    if ((m.label !== 'mistake' && m.label !== 'blunder') || !urls.has(m.gameUrl)) continue
    const group = GROUP_OF[primaryTag(m.tags)]
    const w = byGroup.get(group) ?? { group, count: 0, blunders: 0, costPerGame: 0, worst: m }
    w.count++
    if (m.label === 'blunder') w.blunders++
    w.costPerGame += m.cost
    if (m.cost > w.worst.cost) w.worst = m
    byGroup.set(group, w)
  }
  return [...byGroup.values()]
    .map((w) => ({ ...w, costPerGame: w.costPerGame / games.length }))
    .sort((a, b) => b.costPerGame - a.costPerGame)
}
