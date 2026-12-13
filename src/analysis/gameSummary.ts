import type { Color, EngineScore, GameRecord, MoveLabel, MoveRecord, Phase } from '../data/types'
import { GROUP_OF, GROUP_TEXT, tipFor, type WeaknessGroup } from '../insights/weaknesses'
import { PRINCIPLE_TEXT } from '../insights/openings'
import { WINNING_CP } from '../insights/endgames'
import { LOW_CLOCK_SHARE, RUSHED_MS } from '../insights/time'
import { moveNumber } from '../lib/format'
import { primaryTag, TAG_TITLE } from './explain'
import { LABEL_THRESHOLDS, winPercent } from './winPercent'

// The end-of-game review: what went well and what cost the most, built only
// from the engine's scores, the move labels and the stored game facts.

export interface SummaryPoint {
  text: string
  ply?: number // the move to jump to
  tipId?: string
}

export interface GameSummary {
  counts: Record<MoveLabel, number>
  good: SummaryPoint[]
  problems: SummaryPoint[]
}

const MIN_PHASE_MOVES = 4
const MAX_BIG_MISTAKES = 3
const MAX_PROBLEMS = 6
const MAX_REPEATED_KINDS = 2
const PHASE_NAME: Record<Phase, string> = { opening: 'opening', middlegame: 'middlegame', endgame: 'endgame' }

const isError = (m: MoveRecord) => m.label === 'mistake' || m.label === 'blunder'
const pct = (x: number) => `${Math.round(x)}%`
const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`

// My win% in the position at this index (0 = start), from White's-side evals.
export function myWin(evals: EngineScore[], index: number, myColor: Color): number | null {
  const score = evals[index]
  if (!score) return null
  const w = winPercent(score)
  return myColor === 'white' ? w : 100 - w
}

// How much my winning chances rose on an opponent's move (their mistake),
// or null when the scores aren't there.
export function opponentGift(evals: EngineScore[], ply: number, myColor: Color): { before: number; after: number } | null {
  const before = myWin(evals, ply - 1, myColor)
  const after = myWin(evals, ply, myColor)
  return before === null || after === null ? null : { before, after }
}

export function summarizeGame(game: GameRecord, moves: MoveRecord[], evals: EngineScore[]): GameSummary {
  const mine = [...moves].sort((a, b) => a.ply - b.ply)
  const insights = game.insights
  const counts: Record<MoveLabel, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }
  for (const m of mine) counts[m.label]++
  const errors = mine.filter(isError)
  const good: SummaryPoint[] = []
  // Lower rank = more important; the list is cut to the most important few.
  const ranked: (SummaryPoint & { rank: number })[] = []
  const problem = (rank: number, p: SummaryPoint) => ranked.push({ ...p, rank })

  // --- What went well ---
  const solid = counts.best + counts.good
  if (mine.length >= MIN_PHASE_MOVES && solid / mine.length >= 0.7) {
    good.push({
      text:
        solid === mine.length
          ? `All ${mine.length} of your moves were best or good moves.`
          : `${solid} of your ${mine.length} moves were best or good moves.`,
    })
  }

  if (mine.length >= MIN_PHASE_MOVES && errors.length === 0) {
    good.push({ text: 'No mistakes or blunders all game.' })
  } else {
    for (const phase of ['opening', 'middlegame', 'endgame'] as Phase[]) {
      const inPhase = mine.filter((m) => m.phase === phase)
      if (inPhase.length >= MIN_PHASE_MOVES && !inPhase.some(isError)) {
        good.push({ text: `No mistakes or blunders in the ${PHASE_NAME[phase]} (${plural(inPhase.length, 'move')}).` })
      }
    }
  }

  if (insights && insights.principles.length === 0 && mine.length >= 10) {
    good.push({
      text: 'Your opening followed the principles: no early queen moves, pieces developed and castled within ten moves.',
      tipId: 'opening-principles',
    })
  }

  // Opponent mistakes that I answered well.
  const myByPly = new Map(mine.map((m) => [m.ply, m]))
  const punished: number[] = []
  const missedGifts: number[] = []
  for (let ply = 1; ply < evals.length; ply++) {
    if (myByPly.has(ply)) continue
    const gift = opponentGift(evals, ply, game.myColor)
    if (!gift || gift.after - gift.before < LABEL_THRESHOLDS.mistake) continue
    const reply = myByPly.get(ply + 1)
    if (!reply) continue
    if (reply.label === 'best' || reply.label === 'good') punished.push(reply.ply)
    else if (isError(reply)) missedGifts.push(reply.ply)
  }
  if (punished.length > 0) {
    good.push({
      text: `You made the most of ${plural(punished.length, 'mistake')} by your opponent with a good reply.`,
      ply: punished[0],
    })
  }

  if (game.result === 'win' && game.termination === 'checkmated') good.push({ text: 'You finished the game with checkmate.' })
  if (insights?.bestCp != null && insights.bestCp >= WINNING_CP && game.result === 'win' && game.termination !== 'checkmated') {
    good.push({ text: 'You reached a winning position and went on to win it.' })
  }
  if (insights?.worstCp != null && insights.worstCp <= -WINNING_CP && game.result !== 'loss') {
    good.push({
      text: `You were clearly losing at one point (−3 or worse) and still ${game.result === 'win' ? 'won' : 'drew'}.`,
    })
  }

  const live = game.timeClass !== 'daily' && insights?.baseMs != null
  const base = insights?.baseMs ?? 0
  if (live && insights?.lowestClockMs != null && insights.lowestClockMs >= LOW_CLOCK_SHARE * base && mine.length >= 10) {
    good.push({ text: `You kept more than ${LOW_CLOCK_SHARE * 100}% of your clock all game.`, tipId: 'clock' })
  }

  // --- What cost the most ---
  const tipOf = (m: MoveRecord) => GROUP_TEXT[GROUP_OF[primaryTag(m.tags)]].tipId
  for (const m of [...errors].sort((a, b) => b.cost - a.cost).slice(0, MAX_BIG_MISTAKES).sort((a, b) => a.ply - b.ply)) {
    problem(0, {
      text: `${moveNumber(m.ply)} ${m.san} (${m.label}): ${TAG_TITLE[primaryTag(m.tags)]}. Your winning chances went from ${pct(m.winBefore)} to ${pct(m.winAfter)}.`,
      ply: m.ply,
      tipId: tipOf(m),
    })
  }

  const groups = new Map<WeaknessGroup, MoveRecord[]>()
  for (const m of errors) {
    const g = GROUP_OF[primaryTag(m.tags)]
    groups.set(g, [...(groups.get(g) ?? []), m])
  }
  const repeated = [...groups].filter(([, list]) => list.length >= 2).sort((a, b) => b[1].length - a[1].length)
  for (const [g, list] of repeated.slice(0, MAX_REPEATED_KINDS)) {
    problem(2, {
      text: `${GROUP_TEXT[g].title} happened ${list.length} times this game. ${tipFor(g, game.timeClass)}`,
      tipId: GROUP_TEXT[g].tipId,
    })
  }

  if (missedGifts.length > 0) {
    problem(3, {
      text: `Your opponent made ${plural(missedGifts.length, 'mistake')} that you answered with a mistake of your own.`,
      ply: missedGifts[0],
      tipId: 'checks-captures-threats',
    })
  }

  if (insights?.bestCp != null && insights.bestCp >= WINNING_CP && game.result !== 'win') {
    problem(1, {
      text: `You had a winning position (+3 or better) but ${game.result === 'draw' ? 'drew' : 'lost'}.`,
      tipId: 'endgames',
    })
  }

  if (live) {
    const lowClock = errors.filter((m) => m.clockLeftMs !== null && m.clockLeftMs < LOW_CLOCK_SHARE * base)
    if (lowClock.length > 0) {
      problem(3, {
        text: `${plural(lowClock.length, 'mistake')} came with less than ${LOW_CLOCK_SHARE * 100}% of your clock left.`,
        ply: lowClock[0].ply,
        tipId: 'clock',
      })
    }
    const rushed = errors.filter(
      (m) => m.timeSpentMs !== null && m.timeSpentMs < RUSHED_MS && !lowClock.includes(m),
    )
    if (rushed.length > 0) {
      problem(3, {
        text: `${plural(rushed.length, 'mistake')} played in under ${RUSHED_MS / 1000} seconds while you still had time.`,
        ply: rushed[0].ply,
        tipId: 'clock',
      })
    }
  }
  if (game.result === 'loss' && game.termination === 'timeout') {
    problem(1, { text: 'You lost on time.', tipId: 'clock' })
  }

  for (const flag of insights?.principles ?? []) {
    problem(4, { text: `${PRINCIPLE_TEXT[flag].title}. ${PRINCIPLE_TEXT[flag].tip}`, tipId: 'opening-principles' })
  }

  // A stable sort keeps game order within the same rank.
  const problems = ranked
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_PROBLEMS)
    .map(({ rank: _rank, ...p }) => p)
  return { counts, good, problems }
}
