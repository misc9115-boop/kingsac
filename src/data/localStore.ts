import Dexie, { type EntityTable } from 'dexie'
import type { Settings } from '../lib/settings'
import type { PracticeItem, Repertoire } from '../practice/types'
import type { DataStore } from './store'
import type { GameAnalysis, GameRecord, MoveRecord, SyncState } from './types'

interface SettingsRow extends Settings {
  id: 'me'
  updatedAt: string
}

interface SyncStateRow extends SyncState {
  id: 'me'
}

interface RepertoireRow {
  id: 'me'
  repertoire: Repertoire
}

const EMPTY_SYNC_STATE: SyncState = { doneMonths: [], lastSyncedAt: null }

// The browser's IndexedDB, through Dexie. New tables or indexes go in a new
// this.version(n).stores({...}) call; existing data is kept.
export class LocalDb extends Dexie {
  settings!: EntityTable<SettingsRow, 'id'>
  games!: EntityTable<GameRecord, 'url'>
  syncState!: EntityTable<SyncStateRow, 'id'>
  analyses!: EntityTable<GameAnalysis, 'gameUrl'>
  moves!: Dexie.Table<MoveRecord, [string, number]>
  practice!: EntityTable<PracticeItem, 'key'>
  repertoire!: EntityTable<RepertoireRow, 'id'>

  constructor(name = 'kingsac') {
    super(name)
    this.version(1).stores({ settings: 'id' })
    this.version(2).stores({
      games: 'url, endTime, [timeClass+endTime]',
      syncState: 'id',
    })
    this.version(3).stores({
      analyses: 'gameUrl',
      moves: '[gameUrl+ply], gameUrl, label',
    })
    this.version(4).stores({
      practice: 'key, kind, dueAt',
      repertoire: 'id',
    })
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

    async addGames(games) {
      if (games.length === 0) return 0
      return db.transaction('rw', db.games, async () => {
        const existing = await db.games.bulkGet(games.map((g) => g.url))
        const fresh = games.filter((_, i) => existing[i] === undefined)
        await db.games.bulkAdd(fresh)
        return fresh.length
      })
    },

    async getGame(url) {
      return (await db.games.get(url)) ?? null
    },

    async listGames({ timeClass, limit = 100, offset = 0 } = {}) {
      const query = timeClass
        ? db.games
            .where('[timeClass+endTime]')
            .between([timeClass, Dexie.minKey], [timeClass, Dexie.maxKey])
            .reverse()
        : db.games.orderBy('endTime').reverse()
      return query.offset(offset).limit(limit).toArray()
    },

    async countGames(timeClass, since) {
      return db.games
        .where('[timeClass+endTime]')
        .between([timeClass, since ?? Dexie.minKey], [timeClass, Dexie.maxKey])
        .count()
    },

    async saveAnalysis(analysis, moves) {
      await db.transaction('rw', db.games, db.analyses, db.moves, async () => {
        await db.moves.where('gameUrl').equals(analysis.gameUrl).delete()
        await db.moves.bulkPut(moves)
        await db.analyses.put(analysis)
        await db.games.update(analysis.gameUrl, {
          analyzedAt: analysis.analyzedAt,
          accuracy: analysis.accuracy,
          analysisVersion: analysis.version ?? 1,
          insights: analysis.insights,
        })
      })
    },

    async getAnalysis(gameUrl) {
      const analysis = await db.analyses.get(gameUrl)
      if (!analysis) return null
      const moves = await db.moves.where('[gameUrl+ply]').between([gameUrl, Dexie.minKey], [gameUrl, Dexie.maxKey]).toArray()
      return { analysis, moves }
    },

    async listMoves({ labels } = {}) {
      if (labels) return db.moves.where('label').anyOf(labels).toArray()
      return db.moves.toArray()
    },

    async listPracticeItems() {
      return db.practice.toArray()
    },

    async savePracticeItems(items) {
      await db.practice.bulkPut(items)
    },

    async deletePracticeItems(keys) {
      await db.practice.bulkDelete(keys)
    },

    async getRepertoire() {
      return (await db.repertoire.get('me'))?.repertoire ?? {}
    },

    async saveRepertoire(repertoire) {
      await db.repertoire.put({ id: 'me', repertoire })
    },

    async getSyncState() {
      const row = await db.syncState.get('me')
      return row ? { doneMonths: row.doneMonths, lastSyncedAt: row.lastSyncedAt } : EMPTY_SYNC_STATE
    },

    async saveSyncState(state) {
      await db.syncState.put({ id: 'me', ...state })
    },
  }
}
