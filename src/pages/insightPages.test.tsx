import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { analyzeGame } from '../analysis/analyzeGame'
import { toGameRecord } from '../chesscom/convert'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import type { Explorer } from '../lichess/explorer'
import { loadBook } from '../openings/book'
import { chessComGame, memoryStore } from '../test/fakes'
import { fakeEngine } from '../test/fakeEngine'
import { DashboardPage } from './DashboardPage'
import { LichessCallback } from './LichessCallback'
import { OpeningsPage } from './OpeningsPage'

function renderAt(path: string, store: DataStore, element: ReactNode, route = path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <StoreContext.Provider value={store}>
        <Routes>
          <Route path={route} element={element} />
          <Route path="/openings" element={<p>openings page</p>} />
        </Routes>
      </StoreContext.Provider>
    </MemoryRouter>,
  )
}

// The sample game (1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#), analysed with a
// fake engine that prefers the first legal move. The opening list names it
// Bishop's Opening after 2.Bc4; 3...Nf6 leaves the book.
async function analysedStore(me = 'TestMe') {
  const result = toGameRecord(chessComGame({ url: 'g1' }), me)
  if (!result.ok) throw new Error(result.reason)
  const store = memoryStore()
  await store.addGames([result.game])
  const { analysis, moves } = await analyzeGame(result.game, fakeEngine({}), { depth: 10, book: await loadBook() })
  await store.saveAnalysis(analysis, moves)
  return store
}

beforeEach(() => localStorage.clear())

describe('OpeningsPage', () => {
  it('asks for analysed games first', async () => {
    renderAt('/o', memoryStore(), <OpeningsPage />)
    expect(await screen.findByText(/No analysed games yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connect Lichess' })).toBeInTheDocument()
  })

  it('groups my games by opening and colour', async () => {
    renderAt('/o', await analysedStore(), <OpeningsPage />)
    expect(await screen.findByText("Bishop's Opening")).toBeInTheDocument()
    expect(screen.getByText(/From 1 analysed games/)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: /^As Black\b/ }))
    expect(screen.getByText('No analysed games as black yet.')).toBeInTheDocument()
  })

  it('compares my book exit with Lichess players once connected', async () => {
    localStorage.setItem('kingsac.lichess.token', JSON.stringify({ accessToken: 'tok', expiresAt: null }))
    const lookup = vi.fn(async () => ({
      white: 50,
      draws: 0,
      black: 50,
      moves: [{ uci: 'g8f6', san: 'Nf6', white: 10, draws: 0, black: 30, averageRating: 1000 }],
    }))
    renderAt('/o', await analysedStore('rival'), <OpeningsPage explorer={{ lookup } as Explorer} />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^As Black\b/ }))
    await user.click(screen.getByText("Bishop's Opening"))
    expect(screen.getByText(/You left the book with/)).toHaveTextContent('3... Nf6')
    await user.click(screen.getByRole('button', { name: 'Compare with Lichess players' }))
    // Black to move: Nf6 is in 40 of 100 games and scores 30 of 40 for Black.
    expect(await screen.findByText(/Nf6 is played in 40% of them and scores 75%/)).toBeInTheDocument()
    expect(lookup).toHaveBeenCalledWith('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3')
    expect(screen.getByRole('button', { name: 'Disconnect Lichess' })).toBeInTheDocument()
  })
})

describe('DashboardPage', () => {
  it('summarises endgames and the clock', async () => {
    renderAt('/', await analysedStore(), <DashboardPage />)
    expect(await screen.findByRole('heading', { name: 'Endgames' })).toBeInTheDocument()
    expect(screen.getByText(/0 of 1 games reached an endgame/)).toBeInTheDocument()
    expect(screen.getByText('From 1 Blitz and Rapid game.')).toBeInTheDocument()
  })

  it('points to Sync with nothing analysed', async () => {
    renderAt('/', memoryStore(), <DashboardPage />)
    expect(await screen.findByText(/Nothing to show yet/)).toBeInTheDocument()
  })
})

describe('LichessCallback', () => {
  it('finishes sign-in once and goes to Openings', async () => {
    const finish = vi.fn(async () => ({ accessToken: 'tok', expiresAt: null }))
    renderAt('/lichess-callback?code=c&state=s', memoryStore(), <LichessCallback finish={finish} />, '/lichess-callback')
    expect(await screen.findByText('openings page')).toBeInTheDocument()
    expect(finish).toHaveBeenCalledTimes(1)
  })

  it('shows why sign-in failed', async () => {
    const finish = vi.fn(async () => {
      throw new Error('Lichess access was not granted.')
    })
    renderAt('/lichess-callback?error=access_denied', memoryStore(), <LichessCallback finish={finish} />, '/lichess-callback')
    expect(await screen.findByRole('alert')).toHaveTextContent('Lichess access was not granted.')
  })
})
