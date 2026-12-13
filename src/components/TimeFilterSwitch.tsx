import { TIME_FILTERS, type TimeFilter } from '../lib/timeFilter'

export function TimeFilterSwitch({ value, onChange }: { value: TimeFilter; onChange: (f: TimeFilter) => void }) {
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
