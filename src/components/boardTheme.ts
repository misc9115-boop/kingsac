import type { CSSProperties } from 'react'

// Night study board: forest-green and stone squares, amber for highlights.
export const BOARD_THEME = {
  darkSquareStyle: { backgroundColor: '#3f5f57' } as CSSProperties,
  lightSquareStyle: { backgroundColor: '#b9bfb5' } as CSSProperties,
  darkSquareNotationStyle: { color: '#c9ced6' } as CSSProperties,
  lightSquareNotationStyle: { color: '#3f5f57' } as CSSProperties,
  boardStyle: { borderRadius: '8px', overflow: 'hidden', boxShadow: '0 0 0 1px #2a3039' } as CSSProperties,
}

// The last move, the selected piece and hints.
export const HIGHLIGHT = {
  from: { background: 'rgba(217, 164, 65, 0.45)' } as CSSProperties,
  to: { background: 'rgba(217, 164, 65, 0.65)' } as CSSProperties,
}
