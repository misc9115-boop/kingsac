// Short coaching notes, written in Markdown (src/tips/*.md). Each is general
// chess advice; the screens link to the one that fits a weakness.
const files = import.meta.glob('./*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

export interface Tip {
  id: string
  title: string
  body: string // Markdown without the title line
}

export const TIP_ORDER = [
  'hanging-pieces',
  'checks-captures-threats',
  'forks-pins-skewers',
  'king-safety',
  'opening-principles',
  'endgames',
  'clock',
  'plans',
]

export const TIPS: Tip[] = TIP_ORDER.map((id) => {
  const text = files[`./${id}.md`]
  if (!text) throw new Error(`Missing tip ${id}.md`)
  const [first, ...rest] = text.trim().split('\n')
  return { id, title: first.replace(/^#\s+/, ''), body: rest.join('\n').trim() }
})

export function tipById(id: string): Tip | undefined {
  return TIPS.find((t) => t.id === id)
}
