import { createClient } from '@supabase/supabase-js'
import { env } from './env'

// Only imported once main.tsx has checked that both env vars are set.
export const supabase = createClient(env.supabaseUrl, env.supabaseKey)
