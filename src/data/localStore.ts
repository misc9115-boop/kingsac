import Dexie, { type EntityTable } from 'dexie'
import type { Settings } from '../lib/settings'
import type { DataStore } from './store'

interface SettingsRow extends Settings {
  id: 'me'
  updatedAt: string
}

// The browser's IndexedDB, through Dexie. Later phases add tables with
// new this.version(n).stores({...}) calls; existing data is kept.
export class LocalDb extends Dexie {
  settings!: EntityTable<SettingsRow, 'id'>

  constructor(name = 'kingsac') {
    super(name)
    this.version(1).stores({ settings: 'id' })
  }
}

export function createLocalStore(db: LocalDb = new LocalDb()): DataStore {
  return {
    async getSettings() {
      const row = await db.settings.get('me')
      if (!row) return null
      return { chesscomUsername: row.chesscomUsername, gamesPerControl: row.gamesPerControl }
    },
    async saveSettings(settings) {
      await db.settings.put({ id: 'me', ...settings, updatedAt: new Date().toISOString() })
    },
  }
}
