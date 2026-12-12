import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context'
import { useStore } from '../data/context'
import { DEFAULT_GAMES_PER_CONTROL, MAX_GAMES_PER_CONTROL, validateSettings } from '../lib/settings'

type Status = { kind: 'idle' } | { kind: 'saved' } | { kind: 'error'; message: string }

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function SettingsPage() {
  const { mode, email } = useAuth()
  const store = useStore()
  const [username, setUsername] = useState('')
  const [count, setCount] = useState(String(DEFAULT_GAMES_PER_CONTROL))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  useEffect(() => {
    let active = true
    store
      .getSettings()
      .then((settings) => {
        if (!active || !settings) return
        setUsername(settings.chesscomUsername)
        setCount(String(settings.gamesPerControl))
      })
      .catch((error: unknown) => {
        if (active) setStatus({ kind: 'error', message: messageOf(error) })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [store])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const checked = validateSettings({ chesscomUsername: username, gamesPerControl: count })
    if (!checked.ok) {
      setStatus({ kind: 'error', message: checked.error })
      return
    }
    setSaving(true)
    try {
      await store.saveSettings(checked.value)
      setStatus({ kind: 'saved' })
    } catch (error) {
      setStatus({ kind: 'error', message: messageOf(error) })
    } finally {
      setSaving(false)
    }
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
      <p className="muted small">
        {mode === 'cloud'
          ? `Signed in as ${email ?? 'unknown'}. Data is stored in Supabase.`
          : 'Local mode: no login, and data is stored in this browser only.'}
      </p>
    </section>
  )
}
