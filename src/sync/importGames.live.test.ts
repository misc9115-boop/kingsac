// @vitest-environment node
// Runs a real import against chess.com. Skipped unless a username is given:
//   CHESSCOM_LIVE_USER=<username> npx vitest run src/sync/importGames.live.test.ts
// (behind an HTTPS proxy, also set NODE_USE_ENV_PROXY=1).
import { describe, expect, it } from 'vitest'
import { createChessComClient } from '../chesscom/client'
import { TIME_CLASSES } from '../data/types'
import { memoryStore } from '../test/fakes'
import { importGames, type ImportEvent } from './importGames'

// Node's process, declared here so the app's browser types stay free of Node.
declare const process: { env: Record<string, string | undefined> }
const username = process.env.CHESSCOM_LIVE_USER

describe.skipIf(!username)('importGames against the real chess.com', () => {
  it(
    'imports up to 100 games per time control, then a second sync fetches only the open month',
    async () => {
      const store = memoryStore()
      const log: string[] = []
      const onEvent = (e: ImportEvent) => {
        if (e.type === 'month' && !e.skipped) log.push(`${e.month}: ${e.games} games, ${e.added} new`)
      }
      const client = () =>
        createChessComClient({
          fetch: (input, init) =>
            fetch(input, { ...init, headers: { 'User-Agent': 'kingsac-personal-coach/0.1 (live test)' } }),
          onWait: (ms, reason) => log.push(`${reason}; waiting ${ms / 1000}s`),
        })

      const first = await importGames({ client: client(), store, username: username!, perControl: 100, onEvent })
      const counts = Object.fromEntries(
        await Promise.all(TIME_CLASSES.map(async (tc) => [tc, await store.countGames(tc)])),
      )
      console.log(log.join('\n'))
      console.log('first sync:', JSON.stringify(first), 'stored:', JSON.stringify(counts))

      for (const tc of TIME_CLASSES) expect(counts[tc]).toBeGreaterThanOrEqual(Math.min(100, first.added[tc]))
      const sample = await store.listGames({ limit: 3 })
      for (const g of sample) {
        expect(g.moveCount).toBeGreaterThan(0)
        expect(['win', 'draw', 'loss']).toContain(g.result)
      }
      console.log('newest games:', sample.map((g) => `${g.endTime} ${g.timeClass} ${g.result} vs ${g.oppName} (${g.openingName})`).join(' | '))

      log.length = 0
      const second = await importGames({ client: client(), store, username: username!, perControl: 100, onEvent })
      console.log('second sync:', JSON.stringify(second), log.join(' / '))
      expect(second.monthsFetched).toBeLessThanOrEqual(1 + (first.reachedTarget ? 0 : 0))
    },
    15 * 60_000,
  )
})
