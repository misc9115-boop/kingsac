import { Chess } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { SLOT_COLOR, SLOT_TITLE, type PracticeItem } from '../practice/types'
import { PlayBoard, type BoardArrow } from './PlayBoard'

const REPLY_DELAY_MS = 400

// Plays through an opening line: the other side's moves come by themselves,
// I play mine. A wrong move is shown and taken back, and I try again; the
// line counts as known only if I played every move right first time.
export function DrillTrainer({
  item,
  onResult,
  onNext,
}: {
  item: PracticeItem
  onResult: (solved: boolean) => void
  onNext: () => void
}) {
  const line = item.line!
  const myColor = SLOT_COLOR[line.slot]
  const myTurnAt = (i: number) => (i % 2 === 0) === (myColor === 'white')
  const [index, setIndex] = useState(0)
  const [fen, setFen] = useState(new Chess().fen())
  const [lastMove, setLastMove] = useState<string | null>(null)
  const [misses, setMisses] = useState(0)
  const [hint, setHint] = useState<{ san: string; arrow: BoardArrow } | null>(null)
  const reported = useRef(false)
  const done = index >= line.moves.length

  const myTurn = !done && myTurnAt(index)

  useEffect(() => {
    if (done && !reported.current) {
      reported.current = true
      onResult(misses === 0)
    }
  }, [done, misses, onResult])

  // The other side's move.
  useEffect(() => {
    if (done || myTurn) return
    const timer = setTimeout(() => {
      const chess = new Chess(fen)
      const m = chess.move(line.moves[index])
      setFen(chess.fen())
      setLastMove(m.from + m.to)
      setIndex(index + 1)
    }, REPLY_DELAY_MS)
    return () => clearTimeout(timer)
  }, [done, myTurn, fen, index, line.moves])

  function move(uci: string) {
    if (!myTurn) return
    const chess = new Chess(fen)
    const expected = new Chess(fen).move(line.moves[index])
    const played = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    if (played.san === expected.san) {
      setFen(chess.fen())
      setLastMove(uci)
      setHint(null)
      setIndex(index + 1)
    } else {
      setMisses(misses + 1)
      setHint({ san: expected.san, arrow: { from: expected.from, to: expected.to, color: 'good' } })
    }
  }

  return (
    <div className="trainer">
      <PlayBoard
        id="drill"
        fen={fen}
        orientation={myColor}
        onMove={move}
        disabled={!myTurn}
        lastMove={lastMove}
        arrows={hint ? [hint.arrow] : []}
      />
      <div className="card stack trainer-text">
        <p>
          <strong>{line.name}</strong> <span className="muted small">({line.eco})</span>
        </p>
        <p className="muted small">
          {SLOT_TITLE[line.slot]}: play {myColor === 'white' ? "White's" : "Black's"} moves of this line.
        </p>
        <p className="small">{line.moves.slice(0, index).join(' ') || 'Starting position.'}</p>
        {hint && (
          <p className="error" role="status">
            Not this line. The line plays <strong>{hint.san}</strong> here; play it to go on.
          </p>
        )}
        {done && (
          <>
            <p className={misses === 0 ? 'good' : 'error'} role="status">
              {misses === 0 ? 'Line complete with no mistakes.' : `Line complete, with ${misses} ${misses === 1 ? 'miss' : 'misses'}.`}
            </p>
            <button type="button" onClick={onNext}>
              Next
            </button>
          </>
        )}
      </div>
    </div>
  )
}
