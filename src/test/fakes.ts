import 'fake-indexeddb/auto'
import type { ChessComGame } from '../chesscom/types'
import { createLocalStore, LocalDb } from '../data/localStore'
import type { DataStore } from '../data/store'

let dbCounter = 0

// A real local store on an in-memory IndexedDB, fresh for each call.
export function memoryStore(): DataStore {
  return createLocalStore(new LocalDb(`kingsac-test-${dbCounter++}`))
}

// A store whose unspecified methods fail loudly, for focused screen tests.
export function fakeStore(overrides: Partial<DataStore>): DataStore {
  const missing = (name: string) => () => Promise.reject(new Error(`fakeStore.${name} not set`))
  return {
    getSettings: missing('getSettings'),
    saveSettings: missing('saveSettings'),
    addGames: missing('addGames'),
    getGame: missing('getGame'),
    listGames: missing('listGames'),
    countGames: missing('countGames'),
    saveAnalysis: missing('saveAnalysis'),
    getAnalysis: missing('getAnalysis'),
    listMoves: missing('listMoves'),
    listPracticeItems: missing('listPracticeItems'),
    savePracticeItems: missing('savePracticeItems'),
    deletePracticeItems: missing('deletePracticeItems'),
    getRepertoire: missing('getRepertoire'),
    saveRepertoire: missing('saveRepertoire'),
    getSyncState: missing('getSyncState'),
    saveSyncState: missing('saveSyncState'),
    ...overrides,
  }
}

// A chess.com game in the shape the real API returns (checked December 2026),
// with made-up players.
export function chessComGame(overrides: Partial<ChessComGame> & { endIso?: string } = {}): ChessComGame {
  const { endIso, ...rest } = overrides
  return {
    url: `https://www.chess.com/game/live/${Math.floor(Math.random() * 1e12)}`,
    pgn: SAMPLE_PGN,
    time_control: '180',
    end_time: Math.floor(Date.parse(endIso ?? '2026-12-12T22:28:59Z') / 1000),
    rated: true,
    time_class: 'blitz',
    rules: 'chess',
    eco: 'https://www.chess.com/openings/Italian-Game',
    white: { username: 'TestMe', rating: 500, result: 'win' },
    black: { username: 'rival', rating: 510, result: 'checkmated' },
    ...rest,
  }
}

export const SAMPLE_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.12"]
[Round "-"]
[White "TestMe"]
[Black "rival"]
[Result "1-0"]
[ECO "C50"]
[ECOUrl "https://www.chess.com/openings/Italian-Game"]
[TimeControl "180"]
[Termination "TestMe won by checkmate"]

1. e4 {[%clk 0:02:59.3]} 1... e5 {[%clk 0:02:59.2]} 2. Bc4 {[%clk 0:02:56.8]} 2... Nc6 {[%clk 0:02:59.1]} 3. Qh5 {[%clk 0:02:55.9]} 3... Nf6 {[%clk 0:02:54]} 4. Qxf7# {[%clk 0:02:55.1]} 1-0
`
