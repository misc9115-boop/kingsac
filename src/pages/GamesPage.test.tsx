import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { toGameRecord } from '../chesscom/convert'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import { chessComGame, memoryStore } from '../test/fakes'
import { GamesPage } from './GamesPage'

function renderGames(store: DataStore) {
  render(
    <MemoryRouter>
      <StoreContext.Provider value={store}>
        <GamesPage />
      </StoreContext.Provider>
    </MemoryRouter>,
  )
}

async function storeWith(...raw: ReturnType<typeof chessComGame>[]) {
  const store = memoryStore()
  await store.addGames(raw.map((g) => {
    const r = toGameRecord(g, 'TestMe')
    if (!r.ok) throw new Error(r.reason)
    return r.game
  }))
  return store
}

describe('GamesPage', () => {
  it('points to Sync when there are no games', async () => {
    renderGames(memoryStore())
    expect(await screen.findByRole('link', { name: 'Sync your games' })).toBeInTheDocument()
  })

  it('lists games with result, opponent and opening, and filters by time control', async () => {
    const store = await storeWith(
      chessComGame({ url: 'blitz-win', endIso: '2026-12-12T10:00:00Z' }),
      chessComGame({
        url: 'daily-loss',
        time_class: 'daily',
        time_control: '1/259200',
        endIso: '2026-12-11T10:00:00Z',
        white: { username: 'TestMe', rating: 600, result: 'resigned' },
        black: { username: 'dailyfoe', rating: 650, result: 'win' },
      }),
    )
    renderGames(store)
    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('W')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Italian Game')).toBeInTheDocument()
    expect(within(rows[1]).getByText(/vs dailyfoe/)).toBeInTheDocument()
    expect(within(rows[1]).getByText(/3 days \/ move/)).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('button', { name: /^Daily\b/ }))
    expect(await screen.findAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('L')).toBeInTheDocument()
  })
})
