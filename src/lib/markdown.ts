// The small part of Markdown the tips use: ## headings, paragraphs, "-" and
// "1." lists (indented lines continue an item) and **bold**.

export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: Extract<Block, { kind: 'list' }> | null = null
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
    list = null
  }
  for (const raw of source.split('\n')) {
    const line = raw.trimEnd()
    const item = /^(-|\d+\.)\s+(.*)$/.exec(line)
    if (!line.trim()) {
      flush()
    } else if (line.startsWith('#')) {
      flush()
      blocks.push({ kind: 'heading', text: line.replace(/^#+\s*/, '') })
    } else if (item) {
      if (paragraph.length) flush()
      const ordered = item[1] !== '-'
      if (!list || list.ordered !== ordered) {
        list = { kind: 'list', ordered, items: [] }
        blocks.push(list)
      }
      list.items.push(item[2])
    } else if (list && /^\s+/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`
    } else {
      list = null
      paragraph.push(line.trim())
    }
  }
  flush()
  return blocks
}
