import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/context'
import { DEFAULT_GAMES_PER_CONTROL, MAX_GAMES_PER_CONTROL, validateSettings } from '../lib/settings'

type Status = { kind: 'idle' } | { kind: 'saved' } | { kind: 'error'; message: string }

export function SettingsPage() {
  const { session } = useAuth()
  const [username, setUsername] = useState('')
  const [count, setCount] = useState(String(DEFAULT_GAMES_PER_CONTROL))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  useEffect(() => {
    let active = true
    supabase
      .from('settings')
      .select('chesscom_username, games_per_control')
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) setStatus({ kind: 'error', message: error.message })
        if (data) {
          setUsername(data.chesscom_username ?? '')
          setCount(String(data.games_per_control))
        }
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const checked = validateSettings({ chesscomUsername: username, gamesPerControl: count })
    if (!checked.ok) {
      setStatus({ kind: 'error', message: checked.error })
      return
    }
    setSaving(true)
    const { error } = await supabase.from('settings').upsert({
      user_id: session?.user.id,
      chesscom_username: checked.value.chesscomUsername,
      games_per_control: checked.value.gamesPerControl,
      updated_at: new Date().toISOString(),
    })
    setSaving(false)
    setStatus(error ? { kind: 'error', message: error.message } : { kind: 'saved' })
  }

  if (loading) return <p className="status">Loading…</p>

  return (
    <section>
      <h1>Settings</h1>
      <form onSubmit={onSubmit} className="card form">
        <label>
          chess.com username
          <input
            value={username}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label>
          Games to analyze per time control
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_GAMES_PER_CONTROL}
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </label>
        {status.kind === 'error' && (
          <p role="alert" className="error">
            {status.message}
          </p>
        )}
        {status.kind === 'saved' && <p className="ok">Saved.</p>}
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </form>
      <p className="muted small">Signed in as {session?.user.email}</p>
    </section>
  )
}
