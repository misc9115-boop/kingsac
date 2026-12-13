import { Link, useParams } from 'react-router'
import { Markdown } from '../components/Markdown'
import { tipById, TIPS } from '../tips'

export function TipsPage() {
  return (
    <section className="stack">
      <h1>Tips</h1>
      <p className="muted small">Short notes on the habits behind the most common mistakes.</p>
      <ul className="tip-list">
        {TIPS.map((t) => (
          <li key={t.id}>
            <Link to={`/tips/${t.id}`}>{t.title}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function TipPage() {
  const { id } = useParams()
  const tip = id ? tipById(id) : undefined
  if (!tip) {
    return (
      <section className="stack">
        <h1>Tip not found</h1>
        <Link to="/tips">All tips</Link>
      </section>
    )
  }
  return (
    <article className="stack tip-page">
      <h1>{tip.title}</h1>
      <div className="card">
        <Markdown source={tip.body} />
      </div>
      <Link to="/tips">All tips</Link>
    </article>
  )
}
