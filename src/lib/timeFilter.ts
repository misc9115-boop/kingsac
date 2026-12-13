import type { TimeClass } from '../data/types'

export type TimeFilter = TimeClass | 'all'

export const TIME_FILTERS: { value: TimeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'daily', label: 'Daily' },
]

export const timeFilterLabel = (f: TimeFilter) => TIME_FILTERS.find((x) => x.value === f)?.label ?? 'All'

export function parseTimeFilter(value: string | null | undefined): TimeFilter {
  return TIME_FILTERS.some((f) => f.value === value) ? (value as TimeFilter) : 'all'
}

// The time control chosen on Home, remembered in this browser and shared with Progress.
const KEY = 'kingsac.timeFilter'

export function loadTimeFilter(): TimeFilter {
  try {
    return parseTimeFilter(localStorage.getItem(KEY))
  } catch {
    return 'all'
  }
}

export function saveTimeFilter(f: TimeFilter) {
  try {
    localStorage.setItem(KEY, f)
  } catch {
    // Private mode or storage full: the choice just isn't remembered.
  }
}
