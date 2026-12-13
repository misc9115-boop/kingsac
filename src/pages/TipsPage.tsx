import { Link, useParams, useSearchParams } from 'react-router'
import { Markdown } from '../components/Markdown'
import { parseTimeFilter, timeFilterLabel } from '../lib/timeFilter'
import { tipById, TIPS } from '../tips'
import { timeNote } from '../tips/timeNotes'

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
  const [params] = useSearchParams()
  const tc = parseTimeFilter(params.get('tc'))
  const tip = id ? tipById(id) : undefined
  const note = tip && tc !== 'all' ? timeNote(tip.id, tc) : null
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
      {note && (
        <div className="card">
          <h2>For your {timeFilterLabel(tc)} games</h2>
          <p>{note}</p>
        </div>
      )}
      <div className="card">
        <Markdown source={tip.body} />
      </div>
      <Link to="/tips">All tips</Link>
    </article>
  )
}
