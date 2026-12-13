import type { PracticeItem } from './types'

// A simple Leitner schedule. A solved item moves up a box and waits longer;
// a failed one goes back to box 0 and returns ten minutes later, so it comes
// up again in the same session.
export const BOX_DAYS = [0, 1, 3, 7, 16, 35]
export const RETRY_MINUTES = 10
const DAY_MS = 24 * 60 * 60 * 1000

export function review(item: PracticeItem, solved: boolean, now: Date): PracticeItem {
  const box = solved ? Math.min(item.box + 1, BOX_DAYS.length - 1) : 0
  const wait = solved ? BOX_DAYS[box] * DAY_MS : RETRY_MINUTES * 60 * 1000
  return {
    ...item,
    box,
    dueAt: new Date(now.getTime() + wait).toISOString(),
    attempts: item.attempts + 1,
    solved: item.solved + (solved ? 1 : 0),
    lastResult: solved ? 'solved' : 'failed',
    lastSeenAt: now.toISOString(),
    firstSeenAt: item.firstSeenAt ?? now.toISOString(),
  }
}

export function newItem(fields: Pick<PracticeItem, 'key' | 'kind' | 'puzzle' | 'line'>, now: Date): PracticeItem {
  return {
    ...fields,
    createdAt: now.toISOString(),
    box: 0,
    dueAt: now.toISOString(),
    attempts: 0,
    solved: 0,
    lastResult: null,
    lastSeenAt: null,
    firstSeenAt: null,
  }
}

export const isNew = (item: PracticeItem) => item.attempts === 0

export const SESSION_SIZE = 20
export const NEW_PER_DAY = 10

// What to practise now: items seen before that are due (oldest due first),
// then new items, at most NEW_PER_DAY new ones a day counting those already
// started today. New items take turns by kind (my positions, drills, Lichess
// puzzles), so a long list of one kind does not crowd out the others.
export function sessionQueue(items: PracticeItem[], now: Date, size = SESSION_SIZE): PracticeItem[] {
  const t = now.getTime()
  const due = items
    .filter((i) => !isNew(i) && Date.parse(i.dueAt) <= t)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const startedToday = items.filter((i) => i.firstSeenAt !== null && Date.parse(i.firstSeenAt) >= today.getTime()).length
  const byKind = (['mine', 'line', 'lichess'] as const).map((kind) =>
    items.filter((i) => isNew(i) && i.kind === kind).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
  )
  const fresh: PracticeItem[] = []
  for (let round = 0; byKind.some((list) => round < list.length); round++) {
    for (const list of byKind) if (round < list.length) fresh.push(list[round])
  }
  return [...due, ...fresh.slice(0, Math.max(0, NEW_PER_DAY - startedToday))].slice(0, size)
}
