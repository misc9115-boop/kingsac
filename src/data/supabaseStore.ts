import { supabase } from '../lib/supabase'
import type { DataStore } from './store'
import type { EngineScore, GameAnalysis, GameInsights, GameRecord, MistakeFacts, MoveRecord, TacticTag, TimeClass } from './types'
import type { PracticeItem, Repertoire } from '../practice/types'

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new Error('Not signed in')
  return id
}

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

interface GameRow {
  url: string
  time_class: TimeClass
  time_control: string
  end_time: string
  rated: boolean
  my_color: 'white' | 'black'
  my_rating: number | null
  opp_name: string
  opp_rating: number | null
  result: 'win' | 'draw' | 'loss'
  termination: string
  eco: string | null
  opening_name: string | null
  pgn: string
  move_count: number
  analyzed_at: string | null
  accuracy: number | null
  analysis_version: number | null
  insights: GameInsights | null
}

const GAME_COLUMNS =
  'url, time_class, time_control, end_time, rated, my_color, my_rating, opp_name, opp_rating, result, termination, eco, opening_name, pgn, move_count, analyzed_at, accuracy, analysis_version, insights'

interface MoveRow {
  ply: number
  san: string
  uci: string | null
  fen_before: string
  eval_before_cp: number | null
  eval_after_cp: number | null
  mate_before: number | null
  mate_after: number | null
  best_move: string | null
  best_line: string[] | null
  reply_line: string[] | null
  win_before: number
  win_after: number
  cost: number
  label: MoveRecord['label']
  phase: MoveRecord['phase']
  clock_left_ms: number | null
  time_spent_ms: number | null
  // One-to-one through mistakes.move_id; PostgREST may give an object or a
  // one-element array.
  mistakes?: MistakeRow | MistakeRow[] | null
}

interface MistakeRow {
  tags: TacticTag[]
  facts: MistakeFacts
}

const MOVE_COLUMNS =
  'ply, san, uci, fen_before, eval_before_cp, eval_after_cp, mate_before, mate_after, best_move, best_line, reply_line, win_before, win_after, cost, label, phase, clock_left_ms, time_spent_ms, mistakes(tags, facts)'

function moveFromRow(row: MoveRow, gameUrl: string): MoveRecord {
  const score = (cp: number | null, mate: number | null): EngineScore => ({ cp, mate })
  return {
    gameUrl,
    ply: row.ply,
    san: row.san,
    uci: row.uci ?? '',
    fenBefore: row.fen_before,
    evalBefore: score(row.eval_before_cp, row.mate_before),
    evalAfter: score(row.eval_after_cp, row.mate_after),
    bestMove: row.best_move,
    bestLine: row.best_line ?? [],
    replyLine: row.reply_line ?? [],
    winBefore: row.win_before,
    winAfter: row.win_after,
    cost: row.cost,
    label: row.label,
    phase: row.phase,
    clockLeftMs: row.clock_left_ms,
    timeSpentMs: row.time_spent_ms,
    ...mistakeFields(row.mistakes),
  }
}

function mistakeFields(m: MoveRow['mistakes']): Pick<MoveRecord, 'tags' | 'facts'> {
  const row = Array.isArray(m) ? m[0] : m
  return row ? { tags: row.tags, facts: row.facts } : {}
}

function moveToRow(move: MoveRecord, gameId: string, userId: string) {
  return {
    user_id: userId,
    game_id: gameId,
    ply: move.ply,
    san: move.san,
    uci: move.uci,
    fen_before: move.fenBefore,
    eval_before_cp: move.evalBefore.cp,
    eval_after_cp: move.evalAfter.cp,
    mate_before: move.evalBefore.mate,
    mate_after: move.evalAfter.mate,
    best_move: move.bestMove,
    best_line: move.bestLine,
    reply_line: move.replyLine ?? null,
    win_before: move.winBefore,
    win_after: move.winAfter,
    cost: move.cost,
    label: move.label,
    phase: move.phase,
    clock_left_ms: move.clockLeftMs,
    time_spent_ms: move.timeSpentMs,
  }
}

async function gameIdForUrl(url: string): Promise<string> {
  const row = check(await supabase.from('games').select('id').eq('url', url).single())
  return (row as { id: string }).id
}

function fromRow(row: GameRow): GameRecord {
  return {
    url: row.url,
    timeClass: row.time_class,
    timeControl: row.time_control,
    endTime: new Date(row.end_time).toISOString(),
    rated: row.rated,
    myColor: row.my_color,
    myRating: row.my_rating,
    oppName: row.opp_name,
    oppRating: row.opp_rating,
    result: row.result,
    termination: row.termination,
    eco: row.eco,
    openingName: row.opening_name,
    pgn: row.pgn,
    moveCount: row.move_count,
    analyzedAt: row.analyzed_at,
    accuracy: row.accuracy,
    analysisVersion: row.analysis_version ?? undefined,
    insights: row.insights ?? undefined,
  }
}

function toRow(game: GameRecord, userId: string) {
  return {
    user_id: userId,
    url: game.url,
    time_class: game.timeClass,
    time_control: game.timeControl,
    end_time: game.endTime,
    rated: game.rated,
    my_color: game.myColor,
    my_rating: game.myRating,
    opp_name: game.oppName,
    opp_rating: game.oppRating,
    result: game.result,
    termination: game.termination,
    eco: game.eco,
    opening_name: game.openingName,
    pgn: game.pgn,
    move_count: game.moveCount,
    analyzed_at: game.analyzedAt,
  }
}

interface PracticeRow {
  key: string
  kind: PracticeItem['kind']
  data: Pick<PracticeItem, 'puzzle' | 'line'>
  box: number
  due_at: string
  attempts: number
  solved: number
  last_result: PracticeItem['lastResult']
  last_seen_at: string | null
  first_seen_at: string | null
  created_at: string
}

function practiceFromRow(row: PracticeRow): PracticeItem {
  return {
    key: row.key,
    kind: row.kind,
    ...row.data,
    box: row.box,
    dueAt: row.due_at,
    attempts: row.attempts,
    solved: row.solved,
    lastResult: row.last_result,
    lastSeenAt: row.last_seen_at,
    firstSeenAt: row.first_seen_at,
    createdAt: row.created_at,
  }
}

function practiceToRow(item: PracticeItem, userId: string) {
  return {
    user_id: userId,
    key: item.key,
    kind: item.kind,
    data: { puzzle: item.puzzle, line: item.line },
    box: item.box,
    due_at: item.dueAt,
    attempts: item.attempts,
    solved: item.solved,
    last_result: item.lastResult,
    last_seen_at: item.lastSeenAt,
    first_seen_at: item.firstSeenAt,
    created_at: item.createdAt,
  }
}

// Cloud mode. Row Level Security limits every query to the signed-in user.
export const supabaseStore: DataStore = {
  async getSettings() {
    const data = check(
      await supabase.from('settings').select('chesscom_username, games_per_control').maybeSingle(),
    )
    if (!data) return null
    return {
      chesscomUsername: data.chesscom_username ?? '',
      gamesPerControl: data.games_per_control,
    }
  },

  async saveSettings(settings) {
    check(
      await supabase.from('settings').upsert({
        user_id: await currentUserId(),
        chesscom_username: settings.chesscomUsername,
        games_per_control: settings.gamesPerControl,
        updated_at: new Date().toISOString(),
      }),
    )
  },

  async addGames(games) {
    if (games.length === 0) return 0
    const userId = await currentUserId()
    const inserted = check(
      await supabase
        .from('games')
        .upsert(
          games.map((g) => toRow(g, userId)),
          { onConflict: 'user_id,url', ignoreDuplicates: true },
        )
        .select('url'),
    )
    return inserted?.length ?? 0
  },

  async getGame(url) {
    const row = check(await supabase.from('games').select(GAME_COLUMNS).eq('url', url).maybeSingle())
    return row ? fromRow(row as GameRow) : null
  },

  async listGames({ timeClass, limit = 100, offset = 0 } = {}) {
    let query = supabase.from('games').select(GAME_COLUMNS)
    if (timeClass) query = query.eq('time_class', timeClass)
    const rows = check(
      await query.order('end_time', { ascending: false }).range(offset, offset + limit - 1),
    )
    return (rows as GameRow[]).map(fromRow)
  },

  async countGames(timeClass, since) {
    let query = supabase
      .from('games')
      .select('url', { count: 'exact', head: true })
      .eq('time_class', timeClass)
    if (since) query = query.gte('end_time', since)
    const { count, error } = await query
    if (error) throw new Error(error.message)
    return count ?? 0
  },

  // Not atomic across the three requests; a retry overwrites a partial save.
  async saveAnalysis(analysis, moves) {
    const userId = await currentUserId()
    const gameId = await gameIdForUrl(analysis.gameUrl)
    check(await supabase.from('moves').delete().eq('game_id', gameId))
    if (moves.length > 0) {
      const inserted = check(
        await supabase
          .from('moves')
          .insert(moves.map((m) => moveToRow(m, gameId, userId)))
          .select('id, ply'),
      ) as { id: number; ply: number }[]
      const idByPly = new Map(inserted.map((r) => [r.ply, r.id]))
      const mistakes = moves
        .filter((m) => m.tags && idByPly.has(m.ply))
        .map((m) => ({ user_id: userId, move_id: idByPly.get(m.ply), tags: m.tags, facts: m.facts ?? {} }))
      if (mistakes.length > 0) check(await supabase.from('mistakes').insert(mistakes))
    }
    check(
      await supabase
        .from('games')
        .update({
          analyzed_at: analysis.analyzedAt,
          engine_version: analysis.engine,
          depth: analysis.depth,
          accuracy: analysis.accuracy,
          evals: analysis.evals,
          analysis_version: analysis.version ?? 1,
          insights: analysis.insights ?? null,
        })
        .eq('id', gameId),
    )
  },

  async getAnalysis(gameUrl) {
    const game = check(
      await supabase
        .from('games')
        .select('id, analyzed_at, engine_version, depth, accuracy, evals, analysis_version')
        .eq('url', gameUrl)
        .maybeSingle(),
    ) as {
      id: string
      analyzed_at: string | null
      engine_version: string | null
      depth: number | null
      accuracy: number | null
      evals: EngineScore[] | null
      analysis_version: number | null
    } | null
    if (!game?.analyzed_at) return null
    const rows = check(
      await supabase.from('moves').select(MOVE_COLUMNS).eq('game_id', game.id).order('ply'),
    ) as MoveRow[]
    const analysis: GameAnalysis = {
      version: game.analysis_version ?? 1,
      gameUrl,
      engine: game.engine_version ?? 'Stockfish',
      depth: game.depth ?? 0,
      analyzedAt: game.analyzed_at,
      evals: game.evals ?? [],
      accuracy: game.accuracy,
    }
    return { analysis, moves: rows.map((r) => moveFromRow(r, gameUrl)) }
  },

  async listMoves({ labels } = {}) {
    let query = supabase.from('moves').select(`${MOVE_COLUMNS}, games!inner(url)`)
    if (labels) query = query.in('label', labels)
    // moves.game_id -> games is many-to-one, so PostgREST returns one object.
    const rows = check(await query) as unknown as (MoveRow & { games: { url: string } })[]
    return rows.map((r) => moveFromRow(r, r.games.url))
  },

  async listPracticeItems() {
    const rows = check(await supabase.from('practice_items').select('*'))
    return ((rows ?? []) as unknown as PracticeRow[]).map(practiceFromRow)
  },

  async savePracticeItems(items) {
    if (items.length === 0) return
    const userId = await currentUserId()
    // The first visit can create a puzzle for every past mistake: send them in batches.
    for (let i = 0; i < items.length; i += 500) {
      check(await supabase.from('practice_items').upsert(items.slice(i, i + 500).map((item) => practiceToRow(item, userId))))
    }
  },

  async deletePracticeItems(keys) {
    if (keys.length === 0) return
    check(await supabase.from('practice_items').delete().in('key', keys))
  },

  async getRepertoire() {
    const row = check(await supabase.from('repertoire').select('lines').maybeSingle())
    return ((row as { lines: Repertoire } | null)?.lines ?? {}) as Repertoire
  },

  async saveRepertoire(repertoire) {
    check(await supabase.from('repertoire').upsert({ user_id: await currentUserId(), lines: repertoire }))
  },

  async getSyncState() {
    const data = check(
      await supabase.from('sync_state').select('done_months, last_synced_at').maybeSingle(),
    )
    return {
      doneMonths: data?.done_months ?? [],
      lastSyncedAt: data?.last_synced_at ?? null,
    }
  },

  async saveSyncState(state) {
    check(
      await supabase.from('sync_state').upsert({
        user_id: await currentUserId(),
        done_months: state.doneMonths,
        last_synced_at: state.lastSyncedAt,
      }),
    )
  },
}
