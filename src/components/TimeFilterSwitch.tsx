import { TIME_FILTERS, type TimeFilter } from '../lib/timeFilter'

// The time-control switch. With counts it is drawn as a row of chess-clock
// faces, each showing how many analysed games it holds.
export function TimeFilterSwitch({
  value,
  onChange,
  counts,
}: {
  value: TimeFilter
  onChange: (f: TimeFilter) => void
  counts?: Record<TimeFilter, number>
}) {
  if (counts) {
    return (
      <div className="clock-switch" role="group" aria-label="Time control">
        {TIME_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={value === f.value}
            aria-label={`${f.label} (${counts[f.value]} ${counts[f.value] === 1 ? 'game' : 'games'})`}
            onClick={() => onChange(f.value)}
          >
            <span className="clock-label">
              {f.label}
              <span className="clock-dot" aria-hidden="true" />
            </span>
            <span className="clock-face">{counts[f.value]}</span>
            <span className="clock-sub">{counts[f.value] === 1 ? 'game' : 'games'}</span>
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="segmented" role="group" aria-label="Time control">
      {TIME_FILTERS.map((f) => (
        <button key={f.value} type="button" aria-pressed={value === f.value} onClick={() => onChange(f.value)}>
          {f.label}
        </button>
      ))}
    </div>
  )
}
