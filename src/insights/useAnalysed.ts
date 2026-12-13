import { useEffect, useState } from 'react'
import { useStore } from '../data/context'
import { TIME_CLASSES, type GameRecord, type MoveRecord } from '../data/types'
import { DEFAULT_GAMES_PER_CONTROL } from '../lib/settings'

export interface AnalysedData {
  games: GameRecord[] // analysed games among the newest N per time control
  moves: MoveRecord[] // my moves in those games
  inScope: number // games in the newest N per time control, analysed or not
}

// Loads what the insight screens work on.
export function useAnalysed(): { data: AnalysedData | null; error: string | null } {
  const store = useStore()
  const [data, setData] = useState<AnalysedData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const settings = await store.getSettings()
      const perControl = settings?.gamesPerControl ?? DEFAULT_GAMES_PER_CONTROL
      const lists = await Promise.all(
        TIME_CLASSES.map((timeClass) => store.listGames({ timeClass, limit: perControl })),
      )
      const all = lists.flat()
      const games = all.filter((g) => g.insights)
      const urls = new Set(games.map((g) => g.url))
      const moves = (await store.listMoves()).filter((m) => urls.has(m.gameUrl))
      if (!cancelled) setData({ games, moves, inScope: all.length })
    }
    load().catch((e: unknown) => {
      if (!cancelled) setError(e instanceof Error ? e.message : String(e))
    })
    return () => {
      cancelled = true
    }
  }, [store])

  return { data, error }
}
