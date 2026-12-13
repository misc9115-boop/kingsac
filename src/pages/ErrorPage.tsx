import { Link, useRouteError } from 'react-router'

// Shown inside the app's frame when a screen crashes.
export function ErrorPage() {
  const error = useRouteError()
  const message = error instanceof Error ? error.message : String(error)
  return (
    <section className="stack">
      <h1>Something went wrong</h1>
      <div className="card stack">
        <p>This screen hit an error. Your games and progress are still saved.</p>
        <p className="muted small">{message}</p>
        <p>
          <a href={window.location.href}>Reload this screen</a> or go <Link to="/">Home</Link>.
        </p>
      </div>
    </section>
  )
}
