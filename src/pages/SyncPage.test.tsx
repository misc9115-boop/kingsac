import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { ChessComClient } from '../chesscom/client'
import { ChessComError } from '../chesscom/client'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import { chessComGame, memoryStore } from '../test/fakes'
import { fakeEngine } from '../test/fakeEngine'
import { SyncPage } from './SyncPage'

function renderSync(store: DataStore, client: ChessComClient) {
  render(
    <MemoryRouter>
      <StoreContext.Provider value={store}>
        <SyncPage client={client} />
      </StoreContext.Provider>
    </MemoryRouter>,
  )
}

const oneMonth: ChessComClient = {
  listArchives: async () => ['https://api.chess.com/pub/player/testme/games/2026/12'],
  getMonth: async () => [chessComGame({ url: 'g1' }), chessComGame({ url: 'g2', time_class: 'daily' })],
}

describe('SyncPage', () => {
  it('asks for a username first', async () => {
    renderSync(memoryStore(), oneMonth)
    expect(await screen.findByText(/Add your chess.com username/)).toBeInTheDocument()
  })

  it('imports games and shows the new counts', async () => {
    const store = memoryStore()
    await store.saveSettings({ chesscomUsername: 'TestMe', gamesPerControl: 100 })
    renderSync(store, oneMonth)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sync games' }))
    expect(await screen.findByText(/Done: 2 new games \(Blitz 1, Rapid 0, Daily 1\)/)).toBeInTheDocument()
    expect(screen.getByText('2026/12: 2 games, 2 new')).toBeInTheDocument()
    expect(await store.countGames('daily')).toBe(1)
  })

  it('shows chess.com errors', async () => {
    const store = memoryStore()
    await store.saveSettings({ chesscomUsername: 'nobody', gamesPerControl: 100 })
    renderSync(store, {
      listArchives: async () => {
        throw new ChessComError('not_found', 'chess.com has no player with that username.')
      },
      getMonth: async () => [],
    })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sync games' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('no player with that username')
  })
})

describe('SyncPage: engine analysis', () => {
  it('analyses imported games with the engine', async () => {
    const store = memoryStore()
    await store.saveSettings({ chesscomUsername: 'TestMe', gamesPerControl: 100 })
    const engine = fakeEngine()
    render(
      <MemoryRouter>
        <StoreContext.Provider value={store}>
          <SyncPage client={oneMonth} startEngine={async () => engine} />
        </StoreContext.Provider>
      </MemoryRouter>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Sync games' }))
    await user.click(await screen.findByRole('button', { name: 'Analyse 2 games' }))
    expect(await screen.findByText('Done: analysed 2 games.')).toBeInTheDocument()
    expect(screen.getByText(/games analysed/)).toHaveTextContent('2 of 2 games analysed.')
    expect(engine.terminated).toBe(true)
    expect(screen.queryByRole('button', { name: /Analyse/ })).not.toBeInTheDocument()
  })

  it('shows engine start-up failures', async () => {
    const store = memoryStore()
    await store.saveSettings({ chesscomUsername: 'TestMe', gamesPerControl: 100 })
    render(
      <MemoryRouter>
        <StoreContext.Provider value={store}>
          <SyncPage
            client={oneMonth}
            startEngine={() => Promise.reject(new Error('The chess engine failed to load.'))}
          />
        </StoreContext.Provider>
      </MemoryRouter>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Sync games' }))
    await user.click(await screen.findByRole('button', { name: 'Analyse 2 games' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('failed to load')
  })
})
