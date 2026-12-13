import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { analyzeGame } from '../analysis/analyzeGame'
import { toGameRecord } from '../chesscom/convert'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import { chessComGame, memoryStore } from '../test/fakes'
import { fakeEngine } from '../test/fakeEngine'
import { ReviewPage } from './ReviewPage'

// The real board needs layout APIs jsdom lacks; show the position as text.
vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: { position: string } }) => <div data-testid="board">{options.position}</div>,
}))

function renderReview(store: DataStore, url: string) {
  render(
    <MemoryRouter initialEntries={[`/review?game=${encodeURIComponent(url)}`]}>
      <StoreContext.Provider value={store}>
        <Routes>
          <Route path="/review" element={<ReviewPage />} />
        </Routes>
      </StoreContext.Provider>
    </MemoryRouter>,
  )
}

// The sample game from Black's side: 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#.
async function analysedStore() {
  const result = toGameRecord(chessComGame({ url: 'g1' }), 'rival')
  if (!result.ok) throw new Error(result.reason)
  const store = memoryStore()
  await store.addGames([result.game])
  const afterNf6 = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'
  const beforeNf6 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
  const engine = fakeEngine({
    [beforeNf6]: { score: { cp: -50, mate: null }, bestMove: 'g7g6', pv: ['g7g6', 'h5f3'] },
    [afterNf6]: { score: { cp: null, mate: 1 }, bestMove: 'h5f7', pv: ['h5f7'] },
  })
  const { analysis, moves } = await analyzeGame(result.game, engine, { depth: 10 })
  await store.saveAnalysis(analysis, moves)
  return store
}

describe('ReviewPage', () => {
  it('lists my mistakes and explains one', async () => {
    renderReview(await analysedStore(), 'g1')
    expect(await screen.findByRole('heading', { name: /vs TestMe/ })).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '3... Nf6??' }))
    expect(await screen.findByText('Blunder: allowed a checkmate')).toBeInTheDocument()
    expect(screen.getByText('After Nf6, they can force checkmate in 1: Qxf7#.')).toBeInTheDocument()
    expect(screen.getByText('Better was g6 (g6 Qf3).')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show the better move' }))
    expect(screen.getByTestId('board')).toHaveTextContent('r1bqkbnr/pppp1ppp/2n5/4p2Q')
  })

  it('steps through the moves', async () => {
    renderReview(await analysedStore(), 'g1')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Next move' }))
    expect(screen.getByRole('heading', { name: '1. e4' })).toBeInTheDocument()
    expect(screen.getByText("Your opponent's move.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'End' }))
    expect(screen.getByRole('heading', { name: '4. Qxf7#' })).toBeInTheDocument()
  })

  it('says when a game is not analysed', async () => {
    const result = toGameRecord(chessComGame({ url: 'g2' }), 'TestMe')
    if (!result.ok) throw new Error(result.reason)
    const store = memoryStore()
    await store.addGames([result.game])
    renderReview(store, 'g2')
    expect(await screen.findByText(/not analysed yet/)).toBeInTheDocument()
  })

  it('says when the game is unknown', async () => {
    renderReview(memoryStore(), 'nope')
    expect(await screen.findByText(/not in your imported games/)).toBeInTheDocument()
  })
})
