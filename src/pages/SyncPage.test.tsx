import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { ChessComClient } from '../chesscom/client'
import { ChessComError } from '../chesscom/client'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import { chessComGame, memoryStore } from '../test/fakes'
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
