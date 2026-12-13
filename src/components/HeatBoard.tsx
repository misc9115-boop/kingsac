import { topSquares } from '../insights/heatmap'

const FILES = 'abcdefgh'

// A board coloured by how often something happened on each square, seen from
// White's side. Screen readers get the top squares as text.
export function HeatBoard({ counts, label }: { counts: Map<string, number>; label: string }) {
  const max = Math.max(1, ...counts.values())
  const top = topSquares(counts, 5)
  const squares = []
  for (let rank = 8; rank >= 1; rank--) {
    for (let f = 0; f < 8; f++) {
      const square = `${FILES[f]}${rank}`
      const n = counts.get(square) ?? 0
      const dark = (f + rank) % 2 === 1
      squares.push(
        <div
          key={square}
          className={`heat-square ${dark ? 'dark' : 'light'} ${n ? 'hot' : ''}`}
          style={n ? { background: `rgba(217, 164, 65, ${(0.3 + 0.7 * (n / max)).toFixed(2)})` } : undefined}
        >
          {n > 0 && <span className="heat-count">{n}</span>}
          {f === 0 && <span className="heat-rank">{rank}</span>}
          {rank === 1 && <span className="heat-file">{FILES[f]}</span>}
        </div>,
      )
    }
  }
  const summary = top.length ? top.map((t) => `${t.square} ${t.count}`).join(', ') : 'none'
  return (
    <div className="heat-board" role="img" aria-label={`${label}. Most often: ${summary}.`}>
      {squares}
    </div>
  )
}
