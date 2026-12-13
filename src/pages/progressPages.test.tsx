import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { analyzeGame } from '../analysis/analyzeGame'
import { toGameRecord } from '../chesscom/convert'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import { loadBook } from '../openings/book'
import { chessComGame, memoryStore } from '../test/fakes'
import { fakeEngine } from '../test/fakeEngine'
import { DashboardPage } from './DashboardPage'
import { ProgressPage } from './ProgressPage'
import { TipPage, TipsPage } from './TipsPage'

const BEFORE_NF6 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
const AFTER_NF6 = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'

// The sample game from Black's side, with 3...Nf6?? allowing Qxf7#.
async function analysedStore() {
  const result = toGameRecord(chessComGame({ url: 'g1' }), 'rival')
  if (!result.ok) throw new Error(result.reason)
  const store = memoryStore()
  await store.addGames([result.game])
  const engine = fakeEngine({
    [BEFORE_NF6]: { score: { cp: -50, mate: null }, bestMove: 'g7g6', pv: ['g7g6', 'h5f3'] },
    [AFTER_NF6]: { score: { cp: null, mate: 1 }, bestMove: 'h5f7', pv: ['h5f7'] },
  })
  const { analysis, moves } = await analyzeGame(result.game, engine, { depth: 10, book: await loadBook() })
  await store.saveAnalysis(analysis, moves)
  return store
}

function renderAt(path: string, store: DataStore, routes: ReactNode) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <StoreContext.Provider value={store}>
        <Routes>{routes}</Routes>
      </StoreContext.Provider>
    </MemoryRouter>,
  )
}

// The time-control choice is remembered in localStorage; start each test clean.
beforeEach(() => localStorage.clear())

describe('Home weaknesses', () => {
  it('ranks what to work on and links to a tip and the worst example', async () => {
    renderAt('/', await analysedStore(), <Route path="/" element={<DashboardPage />} />)
    expect(await screen.findByRole('heading', { name: 'What to work on' })).toBeInTheDocument()
    expect(screen.getByText('Checkmates missed or allowed')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read the tip' })).toHaveAttribute('href', '/tips/king-safety')
    expect(screen.getByRole('link', { name: 'Worst example: 3... Nf6' })).toHaveAttribute(
      'href',
      `/review?game=g1&ply=6`,
    )
  })
})

describe('Home time control', () => {
  it('fits the tips to the chosen time control and remembers the choice', async () => {
    renderAt('/', await analysedStore(), <Route path="/" element={<DashboardPage />} />)
    expect(await screen.findByRole('heading', { name: 'What to work on' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^All \(\d+ games?\)$/ })).toHaveAttribute('aria-pressed', 'true')
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /^Blitz \(\d+ games?\)$/ }))
    expect(screen.getByText(/^In Blitz, check every check your opponent has/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read the tip' })).toHaveAttribute('href', '/tips/king-safety?tc=blitz')
    expect(screen.getByRole('heading', { name: 'Clock' })).toBeInTheDocument()
    expect(localStorage.getItem('kingsac.timeFilter')).toBe('blitz')

    await user.click(screen.getByRole('button', { name: /^Daily \(\d+ games?\)$/ }))
    expect(screen.getByText(/No analysed Daily games yet/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'What to work on' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Clock' })).not.toBeInTheDocument()
  })

  it('opens with the time control chosen last time', async () => {
    localStorage.setItem('kingsac.timeFilter', 'rapid')
    renderAt('/', await analysedStore(), <Route path="/" element={<DashboardPage />} />)
    expect(await screen.findByText(/No analysed Rapid games yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Rapid \(\d+ games?\)$/ })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('ProgressPage', () => {
  it('shows recent figures and weekly charts, filtered by time control', async () => {
    renderAt('/progress', await analysedStore(), <Route path="/progress" element={<ProgressPage />} />)
    expect(await screen.findByRole('img', { name: /^Accuracy by week\. Latest: / })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Blunders a game' })).getByText('1.0')).toBeInTheDocument()
    expect(screen.getByText('What cost you most, recent games')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: /^Daily \(/ }))
    expect(screen.getByText(/No analysed games here yet/)).toBeInTheDocument()
  })
})

describe('Tips', () => {
  it('lists the tips and opens one', async () => {
    renderAt(
      '/tips',
      memoryStore(),
      <>
        <Route path="/tips" element={<TipsPage />} />
        <Route path="/tips/:id" element={<TipPage />} />
      </>,
    )
    await userEvent.setup().click(screen.getByRole('link', { name: 'Forks, pins and skewers' }))
    expect(screen.getByRole('heading', { name: 'Forks, pins and skewers', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Skewers' })).toBeInTheDocument()
  })

  it('adds a line for the time control the tip was opened from', async () => {
    renderAt('/tips/clock?tc=daily', memoryStore(), <Route path="/tips/:id" element={<TipPage />} />)
    expect(screen.getByRole('heading', { name: 'For your Daily games' })).toBeInTheDocument()
    expect(screen.getByText(/^Daily games give days per move/)).toBeInTheDocument()
  })

  it('shows no extra line without a time control', async () => {
    renderAt('/tips/clock', memoryStore(), <Route path="/tips/:id" element={<TipPage />} />)
    expect(screen.queryByRole('heading', { name: /^For your/ })).not.toBeInTheDocument()
  })
})
