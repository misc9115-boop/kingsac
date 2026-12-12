import { supabase } from '../lib/supabase'
import type { DataStore } from './store'
import type { GameRecord, TimeClass } from './types'

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new Error('Not signed in')
  return id
}

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

interface GameRow {
  url: string
  time_class: TimeClass
  time_control: string
  end_time: string
  rated: boolean
  my_color: 'white' | 'black'
  my_rating: number | null
  opp_name: string
  opp_rating: number | null
  result: 'win' | 'draw' | 'loss'
  termination: string
  eco: string | null
  opening_name: string | null
  pgn: string
  move_count: number
  analyzed_at: string | null
}

const GAME_COLUMNS =
  'url, time_class, time_control, end_time, rated, my_color, my_rating, opp_name, opp_rating, result, termination, eco, opening_name, pgn, move_count, analyzed_at'

function fromRow(row: GameRow): GameRecord {
  return {
    url: row.url,
    timeClass: row.time_class,
    timeControl: row.time_control,
    endTime: new Date(row.end_time).toISOString(),
    rated: row.rated,
    myColor: row.my_color,
    myRating: row.my_rating,
    oppName: row.opp_name,
    oppRating: row.opp_rating,
    result: row.result,
    termination: row.termination,
    eco: row.eco,
    openingName: row.opening_name,
    pgn: row.pgn,
    moveCount: row.move_count,
    analyzedAt: row.analyzed_at,
  }
}

function toRow(game: GameRecord, userId: string) {
  return {
    user_id: userId,
    url: game.url,
    time_class: game.timeClass,
    time_control: game.timeControl,
    end_time: game.endTime,
    rated: game.rated,
    my_color: game.myColor,
    my_rating: game.myRating,
    opp_name: game.oppName,
    opp_rating: game.oppRating,
    result: game.result,
    termination: game.termination,
    eco: game.eco,
    opening_name: game.openingName,
    pgn: game.pgn,
    move_count: game.moveCount,
    analyzed_at: game.analyzedAt,
  }
}

// Cloud mode. Row Level Security limits every query to the signed-in user.
export const supabaseStore: DataStore = {
  async getSettings() {
    const data = check(
      await supabase.from('settings').select('chesscom_username, games_per_control').maybeSingle(),
    )
    if (!data) return null
    return {
      chesscomUsername: data.chesscom_username ?? '',
      gamesPerControl: data.games_per_control,
    }
  },

  async saveSettings(settings) {
    check(
      await supabase.from('settings').upsert({
        user_id: await currentUserId(),
        chesscom_username: settings.chesscomUsername,
        games_per_control: settings.gamesPerControl,
        updated_at: new Date().toISOString(),
      }),
    )
  },

  async addGames(games) {
    if (games.length === 0) return 0
    const userId = await currentUserId()
    const inserted = check(
      await supabase
        .from('games')
        .upsert(
          games.map((g) => toRow(g, userId)),
          { onConflict: 'user_id,url', ignoreDuplicates: true },
        )
        .select('url'),
    )
    return inserted?.length ?? 0
  },

  async listGames({ timeClass, limit = 100, offset = 0 } = {}) {
    let query = supabase.from('games').select(GAME_COLUMNS)
    if (timeClass) query = query.eq('time_class', timeClass)
    const rows = check(
      await query.order('end_time', { ascending: false }).range(offset, offset + limit - 1),
    )
    return (rows as GameRow[]).map(fromRow)
  },

  async countGames(timeClass, since) {
    let query = supabase
      .from('games')
      .select('url', { count: 'exact', head: true })
      .eq('time_class', timeClass)
    if (since) query = query.gte('end_time', since)
    const { count, error } = await query
    if (error) throw new Error(error.message)
    return count ?? 0
  },

  async getSyncState() {
    const data = check(
      await supabase.from('sync_state').select('done_months, last_synced_at').maybeSingle(),
    )
    return {
      doneMonths: data?.done_months ?? [],
      lastSyncedAt: data?.last_synced_at ?? null,
    }
  },

  async saveSyncState(state) {
    check(
      await supabase.from('sync_state').upsert({
        user_id: await currentUserId(),
        done_months: state.doneMonths,
        last_synced_at: state.lastSyncedAt,
      }),
    )
  },
}
