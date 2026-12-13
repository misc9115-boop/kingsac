import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { finishConnect } from '../lichess/oauth'

// Lichess sends the browser back here after "Connect Lichess".
export function LichessCallback({ finish = finishConnect }: { finish?: typeof finishConnect }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    // The code can be used once; React may run effects twice in development.
    if (started.current) return
    started.current = true
    finish(params)
      .then(() => navigate('/openings', { replace: true }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [finish, params, navigate])

  return (
    <section>
      <h1>Connecting Lichess</h1>
      {error ? (
        <div className="card stack">
          <p role="alert" className="error">{error}</p>
          <Link to="/openings">Back to Openings</Link>
        </div>
      ) : (
        <p className="status">Finishing sign-in…</p>
      )}
    </section>
  )
}
