import { Chess, type Color as ChessColor, type PieceSymbol, type Square } from 'chess.js'
import type { MistakeFacts, MoveRecord, TacticTag } from '../data/types'

// Board checks that say *why* a move was bad, in terms a beginner can act on.
// They only describe what the engine's lines actually contain: every tag is
// checked on the engine's best move for me or its best reply for them.

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

const other = (c: ChessColor): ChessColor => (c === 'w' ? 'b' : 'w')

function moveFromUci(chess: Chess, uci: string) {
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return null
  }
}

function moveFromSan(chess: Chess, san: string) {
  try {
    return chess.move(san)
  } catch {
    return null
  }
}

// Static exchange on `square`, starting with the capture `first` (SAN or UCI
// already applied by the caller is not assumed): plays out captures on that
// square with the least valuable legal capturer each time, letting either
// side stop when continuing would lose. Returns the material the side that
// makes the first capture gains (in pawns).
export function staticExchange(fen: string, firstSan: string): number {
  const chess = new Chess(fen)
  const first = moveFromSan(chess, firstSan)
  if (!first?.captured) return 0
  const square = first.to
  const gains: number[] = [PIECE_VALUE[first.captured]]
  let onSquare = PIECE_VALUE[first.promotion ?? first.piece]
  // Keep capturing back and forth on the square.
  for (;;) {
    const captures = chess
      .moves({ verbose: true })
      .filter((m) => m.to === square && m.captured)
      .sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece])
    if (captures.length === 0) break
    const next = captures[0]
    gains.push(onSquare - gains[gains.length - 1])
    onSquare = PIECE_VALUE[next.promotion ?? next.piece]
    chess.move(next)
  }
  // Negamax back from the end: a side only continues if it helps.
  for (let i = gains.length - 1; i > 0; i--) {
    gains[i - 1] = -Math.max(-gains[i - 1], gains[i])
  }
  return gains[0]
}

interface Target {
  square: Square
  piece: PieceSymbol
}

// Pieces of `victim` attacked by the piece on `from`, that are worth
// attacking: the king, anything worth more than the attacker, or anything
// left undefended.
function threatenedBy(chess: Chess, from: Square, victim: ChessColor): Target[] {
  const attacker = chess.get(from)
  if (!attacker) return []
  const targets: Target[] = []
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== victim) continue
      if (!chess.attackers(sq.square, attacker.color).includes(from)) continue
      const defended = chess.attackers(sq.square, victim).length > 0
      if (sq.type === 'k' || PIECE_VALUE[sq.type] > PIECE_VALUE[attacker.type] || !defended) {
        targets.push({ square: sq.square, piece: sq.type })
      }
    }
  }
  return targets
}

const DIRECTIONS: Record<string, [number, number][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
}

function squareAt(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null
  return `${'abcdefgh'[file]}${rank + 1}` as Square
}

export interface LineTactic {
  kind: 'pin' | 'skewer'
  front: Target // the piece attacked first
  back: Target // the piece behind it
}

// Pins and skewers by the line piece on `from`: the first enemy piece on a
// line, with a more valuable (pin) or less valuable (skewer) enemy piece
// directly behind it.
function lineTactics(chess: Chess, from: Square): LineTactic[] {
  const piece = chess.get(from)
  if (!piece || !DIRECTIONS[piece.type]) return []
  const file = from.charCodeAt(0) - 97
  const rank = Number(from[1]) - 1
  const found: LineTactic[] = []
  for (const [df, dr] of DIRECTIONS[piece.type]) {
    const hits: Target[] = []
    for (let step = 1; hits.length < 2; step++) {
      const sq = squareAt(file + df * step, rank + dr * step)
      if (!sq) break
      const p = chess.get(sq)
      if (!p) continue
      if (p.color === piece.color) break
      hits.push({ square: sq, piece: p.type })
    }
    if (hits.length < 2) continue
    const [front, back] = hits
    const lv = PIECE_VALUE[piece.type]
    const fv = PIECE_VALUE[front.piece]
    const bv = PIECE_VALUE[back.piece]
    const backDefended = chess.attackers(back.square, other(piece.color)).length > 0
    // A pawn pinned to anything but the king rarely matters.
    if (bv > fv && (back.piece === 'k' || (bv > lv && front.piece !== 'p'))) {
      // Pin: the front piece cannot move without giving up the one behind.
      found.push({ kind: 'pin', front, back })
    } else if (fv > bv && (front.piece === 'k' || fv > lv) && (!backDefended || bv >= lv)) {
      // Skewer: the front piece must move, and the one behind falls.
      found.push({ kind: 'skewer', front, back })
    }
  }
  return found
}

interface MoveTactics {
  fork: Target[] | null
  line: LineTactic | null
  capture: { piece: PieceSymbol; square: Square; gain: number } | null
}

// What a move does: a capture that wins material, a fork, a pin or skewer.
function tacticsOfMove(fen: string, san: string): MoveTactics | null {
  const chess = new Chess(fen)
  const move = moveFromSan(chess, san)
  if (!move) return null
  const victim = other(move.color)
  let capture: MoveTactics['capture'] = null
  if (move.captured) {
    const gain = staticExchange(fen, san)
    if (gain > 0) capture = { piece: move.captured, square: move.to, gain }
  }
  const targets = threatenedBy(chess, move.to, victim)
  const fork = targets.length >= 2 ? targets : null
  const line = lineTactics(chess, move.to)[0] ?? null
  return { fork, line, capture }
}

// Is the side to move's king stuck on its back rank behind its own pawns,
// and checkmated there by a rook or queen?
function isBackRankMate(chess: Chess): boolean {
  if (!chess.isCheckmate()) return false
  const loser = chess.turn()
  const backRank = loser === 'w' ? 0 : 7
  const [king] = chess.findPiece({ type: 'k', color: loser })
  if (!king || Number(king[1]) - 1 !== backRank) return false
  const checkers = chess.attackers(king, other(loser))
  return checkers.every((sq) => {
    const p = chess.get(sq)
    return (p?.type === 'r' || p?.type === 'q') && Number(sq[1]) - 1 === backRank
  })
}

function playLine(fen: string, line: string[]): Chess {
  const chess = new Chess(fen)
  for (const san of line) if (!moveFromSan(chess, san)) break
  return chess
}

// Material from `color`'s side: own minus theirs, in pawns (king excluded).
export function materialBalance(fen: string, color: ChessColor): number {
  let total = 0
  for (const ch of fen.split(' ')[0]) {
    const type = ch.toLowerCase() as PieceSymbol
    if (!(type in PIECE_VALUE) || type === 'k') continue
    const own = (ch === ch.toUpperCase()) === (color === 'w')
    total += own ? PIECE_VALUE[type] : -PIECE_VALUE[type]
  }
  return total
}

// The most the side to move can win right now with one capture and the
// exchanges that follow on that square (0 if nothing wins material).
function bestCaptureGain(chess: Chess): number {
  const fen = chess.fen()
  let best = 0
  for (const m of chess.moves({ verbose: true })) {
    if (m.captured) best = Math.max(best, staticExchange(fen, m.san))
  }
  return best
}

// Material for `color` once pending captures are settled: what is on the
// board, adjusted by what the side to move can win back straight away.
function settledBalance(chess: Chess, color: ChessColor): number {
  const raw = materialBalance(chess.fen(), color)
  const pending = bestCaptureGain(chess)
  return chess.turn() === color ? raw + pending : raw - pending
}

// Plays `line` from `fen` and returns the material change for `color` over
// the whole line, settling captures still pending at its end so a capture
// is not counted before its recapture. Null if the line has fewer than two
// legal moves.
export function materialAfterLine(
  fen: string,
  line: string[],
  color: ChessColor,
): { change: number; moves: string[] } | null {
  const chess = new Chess(fen)
  // The start is taken as it stands: material already won or lost before
  // the line is not what the line does.
  const start = materialBalance(fen, color)
  const played: string[] = []
  for (const san of line) {
    if (!moveFromSan(chess, san)) break
    played.push(san)
  }
  if (played.length < 2) return null
  return { change: settledBalance(chess, color) - start, moves: played }
}

export interface TagResult {
  tags: TacticTag[]
  facts: MistakeFacts
}

// Tags one of my mistakes. `move` must carry fenBefore, san, the engine's
// bestLine for me and replyLine (its best answer for them after my move).
export function tagMistake(
  move: Pick<MoveRecord, 'fenBefore' | 'san' | 'uci' | 'bestLine' | 'replyLine' | 'evalBefore' | 'evalAfter'>,
): TagResult {
  const tags: TacticTag[] = []
  const facts: MistakeFacts = {}
  const after = new Chess(move.fenBefore)
  const played = moveFromUci(after, move.uci)
  if (!played) return { tags: ['other'], facts }
  const fenAfter = after.fen()
  const replyLine = move.replyLine ?? []
  const reply = replyLine[0]
  const best = move.bestLine[0]

  // Mates.
  const { evalBefore, evalAfter } = move
  if (evalAfter.mate !== null && evalAfter.mate < 0 && !(evalBefore.mate !== null && evalBefore.mate < 0)) {
    tags.push('allowed_mate')
    facts.mateIn = -evalAfter.mate
    if (isBackRankMate(playLine(fenAfter, replyLine))) tags.push('back_rank')
  } else if (evalBefore.mate !== null && evalBefore.mate > 0 && !(evalAfter.mate !== null && evalAfter.mate > 0)) {
    tags.push('missed_mate')
    facts.mateIn = evalBefore.mate
  }

  // Their best reply: does it win material, fork or pin/skewer my pieces?
  if (reply) {
    const t = tacticsOfMove(fenAfter, reply)
    // If my move was itself a capture, their recapture only evens a trade.
    const net = t?.capture ? t.capture.gain - (played.captured ? PIECE_VALUE[played.captured] : 0) : 0
    if (t?.capture && net >= 2) {
      tags.push('hung_piece')
      facts.lost = { piece: t.capture.piece, square: t.capture.square, gain: net }
      if (played.captured) facts.tradedDown = true
    }
    if (t?.fork) {
      tags.push('allowed_fork')
      facts.forked = t.fork
    }
    if (t?.line) {
      tags.push(t.line.kind === 'pin' ? 'allowed_pin' : 'allowed_skewer')
      facts.line = t.line
    }
  }

  // My best move: did I miss free material, a fork, or a pin/skewer?
  if (best && best !== move.san) {
    const t = tacticsOfMove(move.fenBefore, best)
    if (t?.capture && t.capture.gain >= 2) {
      tags.push('missed_material')
      facts.missed = { piece: t.capture.piece, square: t.capture.square, gain: t.capture.gain }
    }
    if (t?.fork) {
      tags.push('missed_fork')
      facts.missedFork = t.fork
    }
    if (t?.line) {
      tags.push(t.line.kind === 'pin' ? 'missed_pin' : 'missed_skewer')
      facts.missedLine = t.line
    }
  }

  // Longer lines: material that changes hands over the next few moves.
  const me = played.color
  if (!tags.includes('hung_piece') && !tags.includes('allowed_mate')) {
    // From the position before my move, through my move and their line.
    const lost = materialAfterLine(move.fenBefore, [move.san, ...replyLine], me)
    if (lost && lost.change <= -2) {
      tags.push('loses_material')
      facts.lineLoss = { amount: -lost.change, line: lost.moves.slice(1) }
    }
  }
  if (!tags.includes('missed_material') && !tags.includes('missed_mate') && best && best !== move.san) {
    const won = materialAfterLine(move.fenBefore, move.bestLine, me)
    if (won && won.change >= 2) {
      tags.push('missed_win')
      facts.lineWin = { amount: won.change, line: won.moves }
    }
  }

  if (tags.length === 0) tags.push('other')
  return { tags, facts }
}
