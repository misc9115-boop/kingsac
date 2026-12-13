import { useId } from 'react'
import { winPercent } from '../analysis/winPercent'
import type { Color, EngineScore, MoveLabel } from '../data/types'

const WIDTH = 1000
const HEIGHT = 120

export interface GraphMark {
  ply: number
  label: MoveLabel
}

// My win% after every half-move (top = winning for me). Click to jump.
// With `upTo`, only the positions up to that index are drawn, so the rest of
// the game stays hidden while you step through it.
export function EvalGraph({
  evals,
  myColor,
  current,
  marks,
  onSelect,
  upTo,
}: {
  evals: EngineScore[] // White's side, one per position
  myColor: Color
  current: number // position index
  marks: GraphMark[]
  onSelect: (index: number) => void
  upTo?: number
}) {
  const hatchId = `hatch${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  if (evals.length < 2) return null
  const last = Math.max(0, Math.min(evals.length - 1, upTo ?? evals.length - 1))
  const span = evals.length - 1
  const mine = evals.slice(0, last + 1).map((e) => {
    const w = winPercent(e)
    return myColor === 'white' ? w : 100 - w
  })
  const x = (i: number) => (i / span) * WIDTH
  const y = (w: number) => HEIGHT - (w / 100) * HEIGHT
  const line = mine.map((w, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(w).toFixed(1)}`).join(' ')
  const area = `${line} L${x(last).toFixed(1)},${HEIGHT} L0,${HEIGHT} Z`

  function pick(event: React.MouseEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - box.left) / box.width
    onSelect(Math.max(0, Math.min(last, Math.round(ratio * span))))
  }

  return (
    <svg
      className="eval-graph"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Your winning chances through the game, now ${Math.round(mine[current] ?? 50)}%`}
      onClick={pick}
    >
      <defs>
        <pattern id={hatchId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" className="eval-hatch-bg" />
          <line x1="0" y1="0" x2="0" y2="8" className="eval-hatch-line" />
        </pattern>
      </defs>
      <rect x="0" y="0" width={WIDTH} height={HEIGHT} className="eval-bg" />
      {last < span && <rect x={x(last)} y="0" width={WIDTH - x(last)} height={HEIGHT} fill={`url(#${hatchId})`} />}
      <path d={area} className="eval-area" />
      <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} className="eval-mid" />
      <path d={line} className="eval-line" vectorEffect="non-scaling-stroke" />
      {marks
        .filter((m) => (m.label === 'mistake' || m.label === 'blunder') && m.ply <= last)
        .map((m) => (
          <circle
            key={m.ply}
            cx={x(m.ply)}
            cy={y(mine[m.ply] ?? 50)}
            r="4"
            className={`eval-mark mark-${m.label}`}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      <line x1={x(current)} x2={x(current)} y1="0" y2={HEIGHT} className="eval-cursor" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
