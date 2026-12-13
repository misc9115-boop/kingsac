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
// A move typed into the form is dropped on the board, as a drag would be.
vi.mock('react-chessboard', () => ({
  Chessboard: ({
    options,
  }: {
    options: { position: string; onPieceDrop?: (a: { sourceSquare: string; targetSquare: string }) => boolean }
  }) => (
    <div>
      <div data-testid="board">{options.position}</div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const input = e.currentTarget.elements.namedItem('move') as HTMLInputElement
          options.onPieceDrop?.({ sourceSquare: input.value.slice(0, 2), targetSquare: input.value.slice(2, 4) })
          input.value = ''
        }}
      >
        <input name="move" aria-label="Move" />
        <button type="submit">Play</button>
      </form>
    </div>
  ),
}))

function renderReview(store: DataStore, url: string, ply?: number, engine = fakeEngine()) {
  render(
    <MemoryRouter initialEntries={[`/review?game=${encodeURIComponent(url)}${ply ? `&ply=${ply}` : ''}`]}>
      <StoreContext.Provider value={store}>
        <Routes>
          <Route path="/review" element={<ReviewPage startEngine={async () => engine} />} />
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
  it('reveals the game one move at a time and explains my moves as I reach them', async () => {
    renderReview(await analysedStore(), 'g1')
    expect(await screen.findByRole('heading', { name: /vs TestMe/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Start of the game' })).toBeInTheDocument()
    // Nothing from later in the game is shown yet.
    expect(screen.queryByRole('list', { name: 'Moves' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Nf6/)).not.toBeInTheDocument()
    expect(screen.getByText('7 moves to go before the summary.')).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Next move' }))
    expect(screen.getByRole('heading', { name: '1. e4' })).toBeInTheDocument()
    expect(screen.getByText("Your opponent's move.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e4' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'e5' })).not.toBeInTheDocument()

    for (let i = 0; i < 5; i++) await user.click(screen.getByRole('button', { name: 'Next move' }))
    expect(screen.getByRole('heading', { name: '3... Nf6??' })).toBeInTheDocument()
    expect(screen.getByText('Blunder: allowed a checkmate')).toBeInTheDocument()
    expect(screen.getByText('After Nf6, they can force checkmate in 1: Qxf7#.')).toBeInTheDocument()
    expect(screen.getByText('Better was g6 (g6 Qf3).')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Game summary' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show the better move' }))
    expect(screen.getByTestId('board')).toHaveTextContent('r1bqkbnr/pppp1ppp/2n5/4p2Q')
  })

  it('goes back and returns to the furthest move reached', async () => {
    renderReview(await analysedStore(), 'g1')
    const user = userEvent.setup()
    for (let i = 0; i < 3; i++) await user.click(await screen.findByRole('button', { name: 'Next move' }))
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('heading', { name: 'Start of the game' })).toBeInTheDocument()
    // Moves already seen stay in the list.
    expect(screen.getByRole('button', { name: 'Bc4' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back to the furthest move you reached' }))
    expect(screen.getByRole('heading', { name: '2. Bc4' })).toBeInTheDocument()
  })

  it('sums up the game at the end', async () => {
    renderReview(await analysedStore(), 'g1')
    const user = userEvent.setup()
    for (let i = 0; i < 7; i++) await user.click(await screen.findByRole('button', { name: 'Next move' }))
    expect(screen.getByRole('heading', { name: '4. Qxf7#' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next move' })).toBeDisabled()
    expect(screen.getByRole('heading', { name: 'Game summary' })).toBeInTheDocument()
    expect(screen.getByText(/You lost\. Your moves:/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What you did well' })).toBeInTheDocument()
    expect(screen.getByText(/3\.\.\. Nf6 \(blunder\): allowed a checkmate\./)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Go to 3...' }))
    expect(screen.getByRole('heading', { name: '3... Nf6??' })).toBeInTheDocument()
  })

  it('opens at the move a link points to', async () => {
    renderReview(await analysedStore(), 'g1', 6)
    expect(await screen.findByRole('heading', { name: '3... Nf6??' })).toBeInTheDocument()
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

  it('lets me try my own moves from a position and checks them with the engine', async () => {
    const engine = fakeEngine()
    renderReview(await analysedStore(), 'g1', 2, engine)
    const user = userEvent.setup()
    expect(await screen.findByRole('heading', { name: '1... e5' })).toBeInTheDocument()

    await user.type(screen.getByLabelText('Move'), 'g1f3')
    await user.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByRole('heading', { name: '2. Nf3' })).toBeInTheDocument()
    expect(screen.getByText('Trying a line')).toBeInTheDocument()
    expect(screen.getByTestId('board')).toHaveTextContent('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b')
    // The engine is asked about the line's position; a level score is 50% for me.
    expect(await screen.findByText('50%')).toBeInTheDocument()
    expect(engine.asked).toContain('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2')

    // The engine's move can be played to carry the line on.
    await user.click(await screen.findByRole('button', { name: /^Play the engine's move/ }))
    expect(screen.getByRole('list', { name: 'Your line' })).toHaveTextContent('2. Nf3')
    expect(screen.getByRole('heading', { name: /^2\.\.\. / })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back one move in your line' }))
    expect(screen.getByRole('heading', { name: '2. Nf3' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back to the game' }))
    expect(screen.getByRole('heading', { name: '1... e5' })).toBeInTheDocument()
    expect(screen.getByTestId('board')).toHaveTextContent('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w')
    // Nothing of the game past where I was got shown.
    expect(screen.queryByRole('button', { name: 'Bc4' })).not.toBeInTheDocument()
  })

  it('tries a line from the better move instead of my mistake', async () => {
    renderReview(await analysedStore(), 'g1', 6)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Show the better move' }))
    await user.type(screen.getByLabelText('Move'), 'g7g6')
    await user.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByRole('heading', { name: '3... g6' })).toBeInTheDocument()
    expect(screen.getByText(/from after 3\. Qh5/)).toBeInTheDocument()
  })
})
