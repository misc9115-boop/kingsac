import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { createChessComClient, type ChessComClient } from '../chesscom/client'
import { AnalysisPanel, type RunningEngine } from '../components/AnalysisPanel'
import { useStore } from '../data/context'
import { TIME_CLASSES, type SyncState, type TimeClass } from '../data/types'
import type { Settings } from '../lib/settings'
import { importGames, type ImportEvent } from '../sync/importGames'

const LABEL: Record<TimeClass, string> = { blitz: 'Blitz', rapid: 'Rapid', daily: 'Daily' }

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function SyncPage({
  client: injectedClient,
  startEngine,
}: {
  client?: ChessComClient
  startEngine?: () => Promise<RunningEngine>
}) {
  const store = useStore()
  const [settings, setSettings] = useState<Settings | null | undefined>(undefined)
  const [counts, setCounts] = useState<Record<TimeClass, number> | null>(null)
  const [syncState, setSyncState] = useState<SyncState | null>(null)
  const [running, setRunning] = useState(false)
  const [log, setLog] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const addLog = useCallback((line: string) => setLog((lines) => [...lines, line]), [])
  const client = useMemo(
    () =>
      injectedClient ??
      createChessComClient({
        onWait: (ms, reason) => addLog(`${reason}; waiting ${Math.round(ms / 1000)} seconds…`),
      }),
    [injectedClient, addLog],
  )

  const load = useCallback(
    () =>
      Promise.all([
        store.getSettings(),
        store.getSyncState(),
        ...TIME_CLASSES.map((tc) => store.countGames(tc)),
      ]).then(([s, state, ...perClass]) => {
        setSettings(s as Settings | null)
        setSyncState(state as SyncState)
        const n = perClass as number[]
        setCounts({ blitz: n[0], rapid: n[1], daily: n[2] })
      }),
    [store],
  )

  useEffect(() => {
    load().catch((e: unknown) => setError(messageOf(e)))
  }, [load])

  async function run() {
    if (!settings?.chesscomUsername) return
    setRunning(true)
    setError(null)
    setLog([])
    let skipped = 0
    const onEvent = (event: ImportEvent) => {
      if (event.type === 'archives') {
        addLog(`Found ${event.months} months of games on chess.com.`)
      } else if (event.type === 'month') {
        if (event.skipped) skipped++
        else addLog(`${event.month}: ${event.games} games, ${event.added} new`)
      } else {
        if (skipped > 0) addLog(`Skipped ${skipped} months already imported.`)
        const total = TIME_CLASSES.reduce((sum, tc) => sum + event.added[tc], 0)
        const parts = TIME_CLASSES.map((tc) => `${LABEL[tc]} ${event.added[tc]}`).join(', ')
        addLog(`Done: ${total} new games (${parts}).`)
        if (!event.reachedTarget) {
          addLog('chess.com has fewer older games than the target for some time controls.')
        }
      }
    }
    try {
      await importGames({
        client,
        store,
        username: settings.chesscomUsername,
        perControl: settings.gamesPerControl,
        onEvent,
      })
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setRunning(false)
      await load().catch(() => {})
    }
  }

  if (settings === undefined) return <p className="status">Loading…</p>

  return (
    <section className="sync-page wide stack-lg">
      <div className="page-head">
        <h1>Sync</h1>
        <p className="muted">Bring in your games from chess.com, then let the engine go through them.</p>
      </div>

      {!settings?.chesscomUsername ? (
        <div className="card">
          <p>
            Add your chess.com username in <Link to="/settings">Settings</Link> first.
          </p>
        </div>
      ) : (
        <div className="sync-grid">
        <div className="card stack sync-panel">
          <div className="panel-head">
            <span className="eyebrow accent">Step 1 · chess.com import</span>
            <span className="chip">{settings.chesscomUsername}</span>
          </div>
          <p>
            Imports the newest {settings.gamesPerControl} Blitz, Rapid and Daily games of{' '}
            <strong>{settings.chesscomUsername}</strong>. Bullet and variants are skipped.
          </p>
          {counts && (
            <ul className="fill-meters" aria-label="Stored games">
              {TIME_CLASSES.map((tc) => (
                <li key={tc}>
                  <span className="eyebrow">{LABEL[tc]}</span>
                  <span className="meter" aria-hidden="true">
                    <span style={{ width: `${Math.min(100, (counts[tc] / settings.gamesPerControl) * 100)}%` }} />
                  </span>
                  <span className="mono fill-count">
                    {counts[tc]}
                    <span className="muted"> / {settings.gamesPerControl}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">
            {syncState?.lastSyncedAt
              ? `Last synced ${new Date(syncState.lastSyncedAt).toLocaleString()}`
              : 'Not synced yet.'}{' '}
            The first sync goes back through older months and can take a minute or two.
          </p>
          <button type="button" onClick={() => void run()} disabled={running}>
            {running ? 'Syncing…' : 'Sync games'}
          </button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {log.length > 0 && (
            <ol className="log terminal" aria-label="Sync progress">
              {log.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          )}
        </div>

        {counts && (
          <AnalysisPanel
            perControl={settings.gamesPerControl}
            reloadKey={`${syncState?.lastSyncedAt}-${counts.blitz}-${counts.rapid}-${counts.daily}`}
            startEngine={startEngine}
          />
        )}
        </div>
      )}
    </section>
  )
}
