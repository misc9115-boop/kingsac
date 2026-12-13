import type { MistakeFacts, MoveRecord, PieceOnSquare, TacticTag } from '../data/types'
import { PIECE_NAME, PIECE_VALUE } from './tactics'

// Plain-English explanations, filled in from the facts the board checks and
// the engine produced. They never say more than those facts support.

export interface Explanation {
  title: string // e.g. "Blunder: hung a piece"
  lines: string[] // what happened, in order
  better: string | null // the engine's better move and line
  tip: string | null
}

export const TAG_TITLE: Record<TacticTag, string> = {
  allowed_mate: 'allowed a checkmate',
  missed_mate: 'missed a checkmate',
  back_rank: 'back-rank weakness',
  hung_piece: 'hung a piece',
  missed_material: 'missed free material',
  allowed_fork: 'allowed a fork',
  missed_fork: 'missed a fork',
  allowed_pin: 'allowed a pin',
  missed_pin: 'missed a pin',
  allowed_skewer: 'allowed a skewer',
  missed_skewer: 'missed a skewer',
  loses_material: 'lost material',
  missed_win: 'missed a winning line',
  other: 'positional or longer-range mistake',
}

export const TAG_TIP: Record<TacticTag, string> = {
  allowed_mate:
    'Before every move, look at every check your opponent could give after it.',
  missed_mate: 'Start each move by looking at all your checks: one of them may be mate.',
  back_rank:
    'When the board opens up, give your king an escape square (a pawn move such as h3) before it is too late.',
  hung_piece:
    'Before you let go of a piece, ask: what does this move leave undefended, and what can they capture now?',
  missed_material:
    "Before every move, look at every capture you have. Is anything of theirs undefended?",
  allowed_fork:
    'Watch for squares where one enemy piece, often a knight, could attack two of yours at once.',
  missed_fork: 'Look for a move that attacks two pieces at once, especially with checks.',
  allowed_pin:
    'Avoid lining up a piece in front of your king or queen on an open line.',
  missed_pin:
    'Look for their pieces standing in a line in front of their king or queen.',
  allowed_skewer:
    'Keep your king and other big pieces off the same open line.',
  missed_skewer:
    'Check lines where their king or queen stands in front of another piece.',
  loses_material:
    'Before each move, look at their checks, captures and threats after it, a couple of moves deep.',
  missed_win:
    'Look for forcing moves first: checks, captures and threats. They often win material.',
  other: 'Compare your move with the better one and look at what changes in the position.',
}

const LABEL_WORD: Record<MoveRecord['label'], string> = {
  best: 'Best move',
  good: 'Good move',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}

// Most useful tag first.
const TAG_ORDER: TacticTag[] = [
  'allowed_mate',
  'missed_mate',
  'hung_piece',
  'allowed_fork',
  'allowed_skewer',
  'allowed_pin',
  'missed_material',
  'missed_fork',
  'missed_skewer',
  'missed_pin',
  'loses_material',
  'missed_win',
  'back_rank',
  'other',
]

export function primaryTag(tags: TacticTag[] | undefined): TacticTag {
  if (!tags || tags.length === 0) return 'other'
  return TAG_ORDER.find((t) => tags.includes(t)) ?? 'other'
}

const piece = (p: PieceOnSquare) => `${PIECE_NAME[p.piece]} on ${p.square}`
const list = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

// Material in the points beginners learn: pawn 1, knight or bishop 3,
// rook 5, queen 9.
function points(n: number): string {
  const rounded = Math.round(n)
  return `${rounded} ${rounded === 1 ? 'point' : 'points'} of material`
}

// "wins it" when the whole piece is lost for nothing, else the net points.
function winsPiece(target: PieceOnSquare & { gain: number }): string {
  return target.gain >= PIECE_VALUE[target.piece] ? 'wins it for nothing' : `wins ${points(target.gain)}`
}

function lineText(facts: MistakeFacts, tag: TacticTag, move: MoveRecord): string | null {
  const reply = move.replyLine?.[0]
  const best = move.bestLine[0]
  switch (tag) {
    case 'allowed_mate':
      return `After ${move.san}, they can force checkmate in ${facts.mateIn}: ${(move.replyLine ?? []).join(' ')}.`
    case 'missed_mate':
      return `You had checkmate in ${facts.mateIn}: ${move.bestLine.join(' ')}.`
    case 'back_rank':
      return 'The mate lands on your back rank, where your own pawns box your king in.'
    case 'hung_piece':
      if (!facts.lost) return null
      return facts.tradedDown
        ? `${move.san} was a bad trade: after ${reply} takes your ${piece(facts.lost)}, you are ${points(facts.lost.gain)} down from the exchange.`
        : `${move.san} left your ${piece(facts.lost)} open to capture: ${reply} ${winsPiece(facts.lost)}.`
    case 'loses_material':
      return facts.lineLoss
        ? `After ${move.san}, their best line ${facts.lineLoss.line.join(' ')} wins ${points(facts.lineLoss.amount)} from you.`
        : null
    case 'missed_win':
      return facts.lineWin
        ? `${facts.lineWin.line.join(' ')} would have won ${points(facts.lineWin.amount)}.`
        : null
    case 'missed_material':
      return facts.missed
        ? `${best} would have taken their ${piece(facts.missed)}, ${facts.missed.gain >= PIECE_VALUE[facts.missed.piece] ? 'for nothing' : `winning ${points(facts.missed.gain)}`}.`
        : null
    case 'allowed_fork':
      return facts.forked
        ? `After ${move.san}, ${reply} attacks your ${list(facts.forked.map(piece))} at once (a fork).`
        : null
    case 'missed_fork':
      return facts.missedFork
        ? `${best} would have attacked their ${list(facts.missedFork.map(piece))} at once (a fork).`
        : null
    case 'allowed_pin':
    case 'allowed_skewer':
      return facts.line
        ? facts.line.kind === 'pin'
          ? `After ${move.san}, ${reply} pins your ${piece(facts.line.front)} to your ${piece(facts.line.back)}.`
          : `After ${move.san}, ${reply} skewers your ${piece(facts.line.front)}: when it moves, your ${piece(facts.line.back)} falls.`
        : null
    case 'missed_pin':
    case 'missed_skewer':
      return facts.missedLine
        ? facts.missedLine.kind === 'pin'
          ? `${best} would have pinned their ${piece(facts.missedLine.front)} to their ${piece(facts.missedLine.back)}.`
          : `${best} would have skewered their ${piece(facts.missedLine.front)}, winning the ${piece(facts.missedLine.back)} behind it.`
        : null
    case 'other':
      return `${move.san} lowered your winning chances from ${Math.round(move.winBefore)}% to ${Math.round(move.winAfter)}%, but no simple tactic explains it; compare it with the better line below.`
  }
}

export function explainMove(move: MoveRecord): Explanation {
  const label = LABEL_WORD[move.label]
  if (move.label === 'best' || move.label === 'good') {
    return { title: label, lines: [], better: null, tip: null }
  }
  const tags = move.tags ?? ['other']
  const facts = move.facts ?? {}
  const main = primaryTag(tags)
  const ordered = TAG_ORDER.filter((t) => tags.includes(t))
  const lines = ordered
    .map((t) => lineText(facts, t, move))
    .filter((l): l is string => l !== null)
  lines.push(
    `Your winning chances went from ${Math.round(move.winBefore)}% to ${Math.round(move.winAfter)}%.`,
  )
  // Don't repeat it when "other" already said it.
  if (main === 'other') lines.pop()
  const better =
    move.bestLine.length > 0 && move.bestLine[0] !== move.san
      ? `Better was ${move.bestLine[0]}${move.bestLine.length > 1 ? ` (${move.bestLine.join(' ')})` : ''}.`
      : null
  return { title: `${label}: ${TAG_TITLE[main]}`, lines, better, tip: TAG_TIP[main] }
}
