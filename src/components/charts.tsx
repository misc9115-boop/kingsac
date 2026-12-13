import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

// Charts for the Progress and Home screens, after the dataviz guidance: one
// series per chart (so no legend), a 2px line with a light wash, a dot at the
// latest point with its value, hairline grid, a crosshair tooltip that also
// works from the keyboard, and the same numbers as a table.

export interface Point {
  label: string // e.g. the week, "Dec 7"
  value: number | null // null = no data that week (a gap)
  note?: string // extra tooltip line, e.g. "4 games"
}

const DEFAULT_WIDTH = 640
const H = 200
const PAD = { top: 16, right: 48, bottom: 28, left: 48 }

// The chart is drawn at its real width, so text keeps its size on a phone.
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0]
  const raw = max / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const ticks: number[] = []
  for (let t = 0; t <= max + 1e-9; t += step) ticks.push(Number(t.toFixed(6)))
  if (ticks[ticks.length - 1] < max) ticks.push(Number((ticks[ticks.length - 1] + step).toFixed(6)))
  return ticks
}

export function LineChart({
  title,
  points,
  format,
  yMax,
  goodDirection,
}: {
  title: string
  points: Point[]
  format: (v: number) => string
  yMax?: number // fixed top of the scale, e.g. 100 for percentages
  goodDirection?: 'up' | 'down' // said in the description for screen readers
}) {
  const [active, setActive] = useState<number | null>(null)
  const descId = useId()
  const { ref, width: W } = useWidth()
  const values = points.map((p) => p.value).filter((v): v is number => v !== null)
  const ticks = niceTicks(yMax ?? Math.max(...values, 0.0001))
  const top = ticks[ticks.length - 1]
  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const x = (i: number) => PAD.left + (points.length === 1 ? plotW / 2 : (i * plotW) / (points.length - 1))
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH

  // The line breaks where a week has no value.
  const segments: { i: number; v: number }[][] = []
  points.forEach((p, i) => {
    if (p.value === null) segments.push([])
    else {
      if (!segments.length) segments.push([])
      segments[segments.length - 1].push({ i, v: p.value })
    }
  })
  const paths = segments.filter((s) => s.length > 0)
  const lastIndex = points.map((p) => p.value !== null).lastIndexOf(true)
  const last = lastIndex >= 0 ? points[lastIndex] : null

  function nearest(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    points.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i
    })
    setActive(best)
  }

  function key(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const step = e.key === 'ArrowRight' ? 1 : -1
      setActive((a) => Math.max(0, Math.min(points.length - 1, (a ?? (step > 0 ? -1 : points.length)) + step)))
    }
  }

  const tip = active !== null ? points[active] : null
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(W / 90))))

  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      {values.length === 0 ? (
        <p className="muted small">No data yet.</p>
      ) : (
        <div className="chart-plot" ref={ref}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`${title}. Latest: ${last && last.value !== null ? format(last.value) : 'none'}.`}
            aria-describedby={descId}
            tabIndex={0}
            onPointerMove={nearest}
            onPointerLeave={() => setActive(null)}
            onKeyDown={key}
            onBlur={() => setActive(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line className="chart-grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
                <text className="chart-axis" x={PAD.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle">
                  {format(t)}
                </text>
              </g>
            ))}
            {points.map((p, i) =>
              (i % labelEvery === 0 && points.length - 1 - i >= labelEvery / 2) || i === points.length - 1 ? (
                <text key={p.label} className="chart-axis" x={x(i)} y={H - 8} textAnchor="middle">
                  {p.label}
                </text>
              ) : null,
            )}
            {paths.map((s) => (
              <g key={s[0].i}>
                {s.length > 1 && (
                  <path
                    className="chart-area"
                    d={`M${x(s[0].i)},${y(0)} ${s.map((p) => `L${x(p.i)},${y(p.v)}`).join(' ')} L${x(s[s.length - 1].i)},${y(0)} Z`}
                  />
                )}
                <path className="chart-line" d={s.map((p, j) => `${j ? 'L' : 'M'}${x(p.i)},${y(p.v)}`).join(' ')} />
                {s.length === 1 && <circle className="chart-dot" cx={x(s[0].i)} cy={y(s[0].v)} r={4} />}
              </g>
            ))}
            {last && last.value !== null && (
              <>
                <circle className="chart-dot" cx={x(lastIndex)} cy={y(last.value)} r={4} />
                <text className="chart-end" x={x(lastIndex) + 10} y={y(last.value)} dominantBaseline="middle">
                  {format(last.value)}
                </text>
              </>
            )}
            {active !== null && (
              <>
                <line className="chart-cross" x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} />
                {points[active].value !== null && (
                  <circle className="chart-dot" cx={x(active)} cy={y(points[active].value!)} r={4} />
                )}
              </>
            )}
          </svg>
          {tip && active !== null && (
            <div
              className="chart-tooltip"
              style={{ left: `${(x(active) / W) * 100}%`, transform: `translateX(${active > points.length / 2 ? '-100%' : '0'})` }}
            >
              <strong>{tip.value === null ? 'no games' : format(tip.value)}</strong>
              <span>{tip.label}</span>
              {tip.note && <span>{tip.note}</span>}
            </div>
          )}
        </div>
      )}
      <p id={descId} className="sr-only">
        {goodDirection === 'up' ? 'Higher is better.' : goodDirection === 'down' ? 'Lower is better.' : ''}
      </p>
      {values.length > 0 && (
        <details className="chart-table">
          <summary>Show as table</summary>
          <table>
            <thead>
              <tr>
                <th>Week</th>
                <th>{title}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.label}>
                  <td>{p.label}</td>
                  <td>{p.value === null ? '–' : format(p.value)}</td>
                  <td className="muted">{p.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  )
}

export interface Bar {
  label: string
  value: number
  detail?: string // tooltip and table text
}

// Ranked horizontal bars in one hue, largest first, value at the tip.
export function BarList({ title, bars, format }: { title: string; bars: Bar[]; format: (v: number) => string }) {
  const max = Math.max(...bars.map((b) => b.value), 0.0001)
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      {bars.length === 0 ? (
        <p className="muted small">No data yet.</p>
      ) : (
        <ul className="bar-list">
          {bars.map((b) => (
            <li key={b.label} tabIndex={0} title={b.detail} aria-label={`${b.label}: ${format(b.value)}. ${b.detail ?? ''}`}>
              <span className="bar-label">{b.label}</span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: `${(b.value / max) * 100}%` }} />
                <span className="bar-value">{format(b.value)}</span>
              </span>
              {b.detail && <span className="bar-detail muted small">{b.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </figure>
  )
}

export function StatTile({
  label,
  value,
  delta,
}: {
  label: string
  value: string
  // up: the direction of the change; good: whether that is an improvement
  // (null: too small to call).
  delta?: { text: string; up: boolean; good: boolean | null }
}) {
  return (
    <div className="stat-tile">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {delta && (
        <span className={`stat-delta ${delta.good === null ? 'muted' : delta.good ? 'delta-good' : 'delta-bad'}`}>
          <span aria-hidden="true">{delta.up ? '▲ ' : '▼ '}</span>
          {delta.text}
          {delta.good !== null && <span className="sr-only">{delta.good ? ' (better)' : ' (worse)'}</span>}
        </span>
      )}
    </div>
  )
}
