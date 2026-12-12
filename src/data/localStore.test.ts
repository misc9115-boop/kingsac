import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createLocalStore, LocalDb } from './localStore'

let counter = 0
const freshStore = () => createLocalStore(new LocalDb(`kingsac-test-${counter++}`))

describe('local store', () => {
  it('has no settings until they are saved', async () => {
    expect(await freshStore().getSettings()).toBeNull()
  })

  it('saves and reads back settings', async () => {
    const store = freshStore()
    await store.saveSettings({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
    expect(await store.getSettings()).toEqual({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
  })

  it('overwrites earlier settings', async () => {
    const store = freshStore()
    await store.saveSettings({ chesscomUsername: 'old', gamesPerControl: 10 })
    await store.saveSettings({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
    expect(await store.getSettings()).toEqual({ chesscomUsername: 'joebkf', gamesPerControl: 100 })
  })

  it('keeps data across a reopened database', async () => {
    const name = `kingsac-test-${counter++}`
    await createLocalStore(new LocalDb(name)).saveSettings({ chesscomUsername: 'joebkf', gamesPerControl: 50 })
    expect(await createLocalStore(new LocalDb(name)).getSettings()).toEqual({
      chesscomUsername: 'joebkf',
      gamesPerControl: 50,
    })
  })
})
