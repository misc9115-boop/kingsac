import { supabase } from '../lib/supabase'
import type { DataStore } from './store'

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new Error('Not signed in')
  return id
}

// Cloud mode. Row Level Security limits every query to the signed-in user.
export const supabaseStore: DataStore = {
  async getSettings() {
    const { data, error } = await supabase
      .from('settings')
      .select('chesscom_username, games_per_control')
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null
    return {
      chesscomUsername: data.chesscom_username ?? '',
      gamesPerControl: data.games_per_control,
    }
  },

  async saveSettings(settings) {
    const { error } = await supabase.from('settings').upsert({
      user_id: await currentUserId(),
      chesscom_username: settings.chesscomUsername,
      games_per_control: settings.gamesPerControl,
      updated_at: new Date().toISOString(),
    })
    if (error) throw new Error(error.message)
  },
}
