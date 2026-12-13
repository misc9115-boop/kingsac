import type { ReactNode } from 'react'
import { parseMarkdown } from '../lib/markdown'

// Renders tips Markdown as React elements; no HTML is passed through.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  )
}

export function Markdown({ source }: { source: string }) {
  return (
    <div className="markdown">
      {parseMarkdown(source).map((b, i) => {
        if (b.kind === 'heading') return <h2 key={i}>{inline(b.text)}</h2>
        if (b.kind === 'paragraph') return <p key={i}>{inline(b.text)}</p>
        const items = b.items.map((t, j) => <li key={j}>{inline(t)}</li>)
        return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>
      })}
    </div>
  )
}
