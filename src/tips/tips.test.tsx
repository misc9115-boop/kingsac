import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { LineChart } from '../components/charts'
import { Markdown } from '../components/Markdown'
import { GROUP_TEXT } from '../insights/weaknesses'
import { parseMarkdown } from '../lib/markdown'
import { tipById, TIPS } from './index'
import { timeNote } from './timeNotes'

describe('tips', () => {
  it('loads every tip with a title and body, and every weakness links to one', () => {
    expect(TIPS).toHaveLength(8)
    for (const t of TIPS) {
      expect(t.title).not.toMatch(/^#/)
      expect(t.body.length).toBeGreaterThan(100)
    }
    for (const g of Object.values(GROUP_TEXT)) expect(tipById(g.tipId)).toBeDefined()
  })

  it('has a line for every tip in every time control', () => {
    for (const t of TIPS) {
      for (const tc of ['blitz', 'rapid', 'daily'] as const) expect(timeNote(t.id, tc)).toMatch(/\S/)
    }
    expect(timeNote('nope', 'blitz')).toBeNull()
  })

  it('parses the Markdown the tips use', () => {
    expect(parseMarkdown('## Head\n\nOne\ntwo.\n\n- a\n  more\n- b\n\n1. x\n2. y')).toEqual([
      { kind: 'heading', text: 'Head' },
      { kind: 'paragraph', text: 'One two.' },
      { kind: 'list', ordered: false, items: ['a more', 'b'] },
      { kind: 'list', ordered: true, items: ['x', 'y'] },
    ])
  })

  it('renders bold text and never raw HTML', () => {
    const { container } = render(<Markdown source={'**Look** at <b>this</b>'} />)
    expect(screen.getByText('Look').tagName).toBe('STRONG')
    expect(container.querySelector('b')).toBeNull()
  })
})

describe('LineChart', () => {
  const points = [
    { label: 'Nov 30', value: 70, note: '3 games' },
    { label: 'Dec 7', value: null, note: '0 games' },
    { label: 'Dec 14', value: 82, note: '5 games' },
  ]

  it('labels the latest value and offers the numbers as a table', () => {
    render(<LineChart title="Accuracy by week" points={points} format={(v) => `${v}%`} yMax={100} />)
    expect(screen.getByRole('img', { name: 'Accuracy by week. Latest: 82%.' })).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('Dec 14' + '82%' + '5 games')
  })

  it('shows a tooltip from the keyboard', async () => {
    render(<LineChart title="Accuracy by week" points={points} format={(v) => `${v}%`} yMax={100} />)
    const user = userEvent.setup()
    await user.tab()
    await user.keyboard('{ArrowRight}')
    expect(document.querySelector('.chart-tooltip')).toHaveTextContent('70%Nov 303 games')
    await user.keyboard('{ArrowRight}')
    expect(document.querySelector('.chart-tooltip')).toHaveTextContent('no gamesDec 7')
  })
})
