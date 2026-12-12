import { archiveMonth, type ChessComClient } from '../chesscom/client'
import { toGameRecord } from '../chesscom/convert'
import type { DataStore } from '../data/store'
import { TIME_CLASSES, type GameRecord, type TimeClass } from '../data/types'

export type ImportEvent =
  | { type: 'archives'; months: number }
  | { type: 'month'; month: string; games: number; added: number; skipped: boolean }
  | { type: 'done'; added: Record<TimeClass, number>; monthsFetched: number; reachedTarget: boolean }

export interface ImportOptions {
  client: ChessComClient
  store: DataStore
  username: string
  perControl: number
  now?: Date
  onEvent?: (event: ImportEvent) => void
}

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthStartIso(month: string): string {
  const [year, mm] = month.split('/').map(Number)
  return new Date(Date.UTC(year, mm - 1, 1)).toISOString()
}

// Imports my newest games until each time control has `perControl` games
// (or chess.com has no older months). Months are walked newest first, so
// the games stored from the current month back to any month form an
// unbroken run, and "games since that month's start" counts them exactly.
// Closed months, once imported, are remembered and never fetched again.
export async function importGames(options: ImportOptions): Promise<ImportEvent & { type: 'done' }> {
  const { client, store, username, perControl, onEvent } = options
  const currentMonth = monthKey(options.now ?? new Date())

  const archives = await client.listArchives(username)
  onEvent?.({ type: 'archives', months: archives.length })

  const state = await store.getSyncState()
  const done = new Set(state.doneMonths)
  const added: Record<TimeClass, number> = { blitz: 0, rapid: 0, daily: 0 }
  let monthsFetched = 0
  let reachedTarget = false

  for (const archiveUrl of archives) {
    const month = archiveMonth(archiveUrl)
    const isClosed = month < currentMonth

    if (isClosed && done.has(month)) {
      onEvent?.({ type: 'month', month, games: 0, added: 0, skipped: true })
    } else {
      const raw = await client.getMonth(archiveUrl, { revalidate: !isClosed })
      monthsFetched++
      const games: GameRecord[] = []
      for (const item of raw) {
        const converted = toGameRecord(item, username)
        if (converted.ok) games.push(converted.game)
      }
      const before = await Promise.all(TIME_CLASSES.map((tc) => store.countGames(tc)))
      const count = await store.addGames(games)
      const after = await Promise.all(TIME_CLASSES.map((tc) => store.countGames(tc)))
      TIME_CLASSES.forEach((tc, i) => (added[tc] += after[i] - before[i]))
      if (isClosed) {
        done.add(month)
        await store.saveSyncState({ doneMonths: [...done].sort(), lastSyncedAt: state.lastSyncedAt })
      }
      onEvent?.({ type: 'month', month, games: games.length, added: count, skipped: false })
    }

    const since = monthStartIso(month)
    const counts = await Promise.all(TIME_CLASSES.map((tc) => store.countGames(tc, since)))
    if (counts.every((n) => n >= perControl)) {
      reachedTarget = true
      break
    }
  }

  await store.saveSyncState({ doneMonths: [...done].sort(), lastSyncedAt: new Date().toISOString() })
  const result = { type: 'done' as const, added, monthsFetched, reachedTarget }
  onEvent?.(result)
  return result
}
