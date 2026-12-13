import { Chess } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { uciLineToSan } from '../analysis/analyzeGame'
import type { Explanation } from '../analysis/explain'
import { fenAtStep, goodEnough, judgeMove } from '../practice/puzzles'
import type { PracticeItem } from '../practice/types'
import { THEME_TITLE } from '../lichess/puzzles'
import { PlayBoard, type BoardArrow } from './PlayBoard'

// My win% after a move, from the engine; null when the engine is unavailable.
export type MoveEvaluator = (fenAfter: string) => Promise<number | null>

type Status =
  | { kind: 'playing' }
  | { kind: 'checking' }
  | { kind: 'solved'; alternative?: boolean }
  | { kind: 'failed'; reason?: string }

const REPLY_DELAY_MS = 400

// Lichess theme keys are camelCase ("mateIn2", "hangingPiece").
function themeName(theme: string): string {
  if (THEME_TITLE[theme]) return THEME_TITLE[theme]
  const words = theme.replace(/([A-Z0-9])/g, ' $1').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function applyUci(fen: string, uci: string): string {
  const chess = new Chess(fen)
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  return chess.fen()
}

export function PuzzleTrainer({
  item,
  explanation,
  evaluate,
  onResult,
  onNext,
}: {
  item: PracticeItem
  explanation?: Explanation
  evaluate?: MoveEvaluator
  onResult: (solved: boolean) => void
  onNext: () => void
}) {
  const puzzle = item.puzzle!
  const kind = item.kind as 'mine' | 'lichess'
  const [step, setStep] = useState(0)
  const [fen, setFen] = useState(puzzle.fen)
  const [lastMove, setLastMove] = useState(puzzle.lastMove)
  const [status, setStatus] = useState<Status>({ kind: 'playing' })
  const reported = useRef(false)
  const myColor = puzzle.fen.split(' ')[1] === 'w' ? 'white' : 'black'

  function finish(next: Status, solved: boolean) {
    setStatus(next)
    if (!reported.current) {
      reported.current = true
      onResult(solved)
    }
  }

  // Their reply in a Lichess puzzle.
  useEffect(() => {
    if (status.kind !== 'playing' || step % 2 === 0) return
    const timer = setTimeout(() => {
      const reply = puzzle.solution[step]
      setFen((f) => applyUci(f, reply))
      setLastMove(reply)
      setStep(step + 1)
    }, REPLY_DELAY_MS)
    return () => clearTimeout(timer)
  }, [step, status.kind, puzzle.solution])

  async function move(uci: string) {
    if (status.kind !== 'playing' || step % 2 === 1) return
    const verdict = judgeMove(puzzle, kind, step, uci)
    const after = applyUci(fen, uci)
    setFen(after)
    setLastMove(uci)
    if (verdict === 'correct') {
      const mated = new Chess(after).isCheckmate()
      if (kind === 'mine' || mated || step + 1 >= puzzle.solution.length) finish({ kind: 'solved' }, true)
      else setStep(step + 1)
      return
    }
    if (verdict === 'ask_engine' && evaluate && puzzle.winBefore !== undefined) {
      setStatus({ kind: 'checking' })
      const win = await evaluate(after).catch(() => null)
      if (win === null) finish({ kind: 'failed', reason: 'The engine could not check this move.' }, false)
      else if (goodEnough(puzzle.winBefore, win)) finish({ kind: 'solved', alternative: true }, true)
      else finish({ kind: 'failed' }, false)
      return
    }
    finish({ kind: 'failed' }, false)
  }

  const done = status.kind === 'solved' || status.kind === 'failed'
  const expected = puzzle.solution[step - (step % 2)]
  const bestSan = uciLineToSan(fenAtStep(puzzle, step - (step % 2)), [expected], 1)[0]
  const engineLine = uciLineToSan(puzzle.fen, puzzle.solution).join(' ')
  const arrows: BoardArrow[] =
    status.kind === 'failed' && expected ? [{ from: expected.slice(0, 2), to: expected.slice(2, 4), color: 'good' }] : []
  // After a miss, show the position the move should have been played in.
  const shownFen = status.kind === 'failed' ? fenAtStep(puzzle, step - (step % 2)) : fen

  return (
    <div className="trainer">
      <PlayBoard
        id="puzzle"
        fen={shownFen}
        orientation={myColor}
        onMove={(uci) => void move(uci)}
        disabled={status.kind !== 'playing' || step % 2 === 1}
        lastMove={status.kind === 'failed' ? null : lastMove}
        arrows={arrows}
      />
      <div className="card stack trainer-text">
        {kind === 'mine' ? (
          <p>
            <strong>{myColor === 'white' ? 'White' : 'Black'} to move.</strong> In your game you played{' '}
            <strong>{puzzle.played}</strong> here. Find a better move.
          </p>
        ) : (
          <p>
            <strong>{myColor === 'white' ? 'White' : 'Black'} to move.</strong> Lichess puzzle
            {puzzle.rating ? `, rated ${puzzle.rating}` : ''}. Find the best move
            {puzzle.solution.length > 1 ? 's' : ''}.
          </p>
        )}
        {status.kind === 'checking' && <p className="status">Checking your move…</p>}
        {status.kind === 'solved' && (
          <p className="good" role="status">
            {status.alternative
              ? `Good move: it keeps the position about as strong. The engine's first choice was ${uciLineToSan(puzzle.fen, puzzle.solution, 1)[0]}.`
              : 'Correct!'}
          </p>
        )}
        {status.kind === 'failed' && (
          <p className="error" role="status">
            {status.reason ?? 'Not this time.'} The best move was <strong>{bestSan}</strong>.
          </p>
        )}
        {done && kind === 'mine' && (
          <>
            <p className="muted small">The engine's line: {engineLine}</p>
            {explanation && (
              <div className="stack">
                <p>
                  <strong>{explanation.title}</strong>
                </p>
                {explanation.lines.map((l) => (
                  <p key={l}>{l}</p>
                ))}
                {explanation.tip && <p className="muted small">{explanation.tip}</p>}
              </div>
            )}
            {puzzle.gameUrl && (
              <Link to={`/review?game=${encodeURIComponent(puzzle.gameUrl)}&ply=${puzzle.ply}`}>See it in the game</Link>
            )}
          </>
        )}
        {done && kind === 'lichess' && puzzle.themes.length > 0 && (
          <p className="muted small">
            Themes: {puzzle.themes.map(themeName).join(', ')}
          </p>
        )}
        {done && (
          <button type="button" onClick={onNext}>
            Next
          </button>
        )}
      </div>
    </div>
  )
}
