import { describe, expect, it } from 'vitest'
import { validateSettings } from './settings'

describe('validateSettings', () => {
  it('accepts a username and count, trimming spaces', () => {
    expect(validateSettings({ chesscomUsername: '  joebkf ', gamesPerControl: '100' })).toEqual({
      ok: true,
      value: { chesscomUsername: 'joebkf', gamesPerControl: 100 },
    })
  })

  it('rejects an empty username or one with spaces', () => {
    expect(validateSettings({ chesscomUsername: '', gamesPerControl: 100 }).ok).toBe(false)
    expect(validateSettings({ chesscomUsername: 'joe bkf', gamesPerControl: 100 }).ok).toBe(false)
  })

  it('rejects counts that are not whole numbers from 1 to 500', () => {
    for (const bad of ['0', '501', '12.5', 'abc', '']) {
      expect(validateSettings({ chesscomUsername: 'joebkf', gamesPerControl: bad }).ok).toBe(false)
    }
  })
})
