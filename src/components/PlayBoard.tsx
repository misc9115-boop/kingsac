import { Chess, type Square } from 'chess.js'
import { useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { BOARD_THEME, HIGHLIGHT } from './boardTheme'

export interface BoardArrow {
  from: string
  to: string
  color: 'good' | 'bad'
}

const ARROW_COLOR = { good: 'rgba(111, 194, 166, 0.9)', bad: 'rgba(240, 123, 107, 0.85)' }

// A board I can move on, by dragging or by tapping a piece and then a square.
// Only legal moves for the side to move are passed on, as UCI; a pawn reaching
// the last rank becomes a queen.
// id is used by the board library in CSS selectors: keep it to letters and dashes.
export function PlayBoard({
  id,
  fen,
  orientation,
  onMove,
  disabled = false,
  lastMove = null,
  arrows = [],
}: {
  id: string
  fen: string
  orientation: 'white' | 'black'
  onMove: (uci: string) => void
  disabled?: boolean
  lastMove?: string | null
  arrows?: BoardArrow[]
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const chess = useMemo(() => new Chess(fen), [fen])
  const turn = chess.turn()

  function tryMove(from: string, to: string): boolean {
    if (disabled) return false
    const move = chess.moves({ square: from as Square, verbose: true }).find((m) => m.to === to)
    if (!move) return false
    setSelected(null)
    onMove(from + to + (move.promotion ? 'q' : ''))
    return true
  }

  function ownPiece(square: string) {
    const piece = chess.get(square as Square)
    return piece !== undefined && piece !== null && piece.color === turn
  }

  function clickSquare(square: string) {
    if (disabled) return
    if (selected && selected !== square && tryMove(selected, square)) return
    setSelected(ownPiece(square) && selected !== square ? square : null)
  }

  const squareStyles: Record<string, React.CSSProperties> = {}
  if (lastMove) {
    squareStyles[lastMove.slice(0, 2)] = HIGHLIGHT.from
    squareStyles[lastMove.slice(2, 4)] = HIGHLIGHT.to
  }
  if (selected) {
    squareStyles[selected] = { background: 'rgba(111, 194, 166, 0.6)' }
    for (const m of chess.moves({ square: selected as Square, verbose: true })) {
      squareStyles[m.to] = {
        background: 'radial-gradient(circle, rgba(20, 23, 28, 0.45) 22%, transparent 24%)',
      }
    }
  }

  return (
    <div className="board">
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          allowDragging: !disabled,
          canDragPiece: ({ square }) => !disabled && square !== null && ownPiece(square),
          onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
          onSquareClick: ({ square }) => clickSquare(square),
          arrows: arrows.map((a) => ({ startSquare: a.from, endSquare: a.to, color: ARROW_COLOR[a.color] })),
          squareStyles,
          ...BOARD_THEME,
        }}
      />
    </div>
  )
}
