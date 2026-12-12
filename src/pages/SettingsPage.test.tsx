import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/context'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import { SettingsPage } from './SettingsPage'
import { fakeStore } from '../test/fakes'

const localAuth: AuthState = {
  mode: 'local',
  status: 'signedIn',
  email: null,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
}

function renderWith(overrides: Partial<DataStore>) {
  const store = fakeStore(overrides)
  render(
    <AuthContext.Provider value={localAuth}>
      <StoreContext.Provider value={store}>
        <SettingsPage />
      </StoreContext.Provider>
    </AuthContext.Provider>,
  )
}

describe('SettingsPage', () => {
  it('loads saved settings into the form', async () => {
    renderWith({
      getSettings: async () => ({ chesscomUsername: 'joebkf', gamesPerControl: 100 }),
      saveSettings: vi.fn(),
    })
    expect(await screen.findByLabelText('chess.com username')).toHaveValue('joebkf')
    expect(screen.getByLabelText('Games to analyze per time control')).toHaveValue(100)
    expect(screen.getByText(/Local mode/)).toBeInTheDocument()
  })

  it('saves valid settings', async () => {
    const saveSettings = vi.fn(async () => {})
    renderWith({ getSettings: async () => null, saveSettings })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('chess.com username'), 'joebkf')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(saveSettings).toHaveBeenCalledWith({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
  })

  it('refuses an invalid username without saving', async () => {
    const saveSettings = vi.fn(async () => {})
    renderWith({ getSettings: async () => null, saveSettings })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('chess.com username'), 'joe bkf')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(saveSettings).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('no spaces')
  })

  it('shows a storage error', async () => {
    renderWith({
      getSettings: async () => null,
      saveSettings: async () => {
        throw new Error('Disk full')
      },
    })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('chess.com username'), 'joebkf')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Disk full')
  })
})
