import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { whiteScore } from '../analysis/analyzeGame'
import { explainMove } from '../analysis/explain'
import { winPercent } from '../analysis/winPercent'
import { DrillTrainer } from '../components/DrillTrainer'
import { PuzzleTrainer, type MoveEvaluator } from '../components/PuzzleTrainer'
import { useStore } from '../data/context'
import type { DataStore } from '../data/store'
import type { MoveRecord, TacticTag } from '../data/types'
import { startBrowserEngine } from '../engine/browserEngine'
import type { UciEngine } from '../engine/uci'
import { useAnalysed } from '../insights/useAnalysed'
import { fetchPuzzles, THEME_TITLE, themesFor } from '../lichess/puzzles'
import { loadBook, type Book } from '../openings/book'
import { mergePuzzles, puzzlesFromMoves } from '../practice/puzzles'
import { lineKey, lineOptions, SLOTS, suggestRepertoire, syncLineItems, type SlotSuggestion } from '../practice/repertoire'
import { isNew, review, sessionQueue } from '../practice/schedule'
import { SLOT_TITLE, type PracticeItem, type Repertoire, type RepertoireLine, type RepertoireSlot } from '../practice/types'

const ENGINE_DEPTH = 12

// The session replaces the page; without this a long page on a phone would
// leave you scrolled past the board.
function toTop() {
  document.documentElement.scrollTop = 0
  document.body.scrollTop = 0
}
const pct = (x: number) => `${Math.round(x * 100)}%`

// Lines up the stored practice items with the analysed games and the
// repertoire: new mistakes become puzzles, drill items follow the repertoire.
async function refreshItems(store: DataStore, moves: MoveRecord[], gameOrder: Map<string, number>, repertoire: Repertoire) {
  const now = new Date()
  const existing = await store.listPracticeItems()
  const ordered = [...moves].sort(
    (a, b) => (gameOrder.get(a.gameUrl) ?? 0) - (gameOrder.get(b.gameUrl) ?? 0) || a.ply - b.ply,
  )
  const puzzles = mergePuzzles(existing, puzzlesFromMoves(ordered, now))
  const lines = syncLineItems(repertoire, existing, now)
  const changed = [...puzzles, ...lines.add]
  if (changed.length) await store.savePracticeItems(changed)
  if (lines.remove.length) await store.deletePracticeItems(lines.remove)
  return store.listPracticeItems()
}

function Counts({ items, kind }: { items: PracticeItem[]; kind: PracticeItem['kind'] }) {
  const mine = items.filter((i) => i.kind === kind)
  const learned = mine.filter((i) => i.box >= 3).length
  const fresh = mine.filter(isNew).length
  return (
    <p className="muted small">
      {mine.length} in all · {fresh} not tried yet · {learned} learned (solved three times in a row)
    </p>
  )
}

function LineChooser({
  slot,
  onAdd,
  exclude,
  onClose,
}: {
  slot: RepertoireSlot
  onAdd: (line: RepertoireLine) => void
  exclude: string[]
  onClose?: () => void
}) {
  const [book, setBook] = useState<Book | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => {
    void loadBook().then(setBook)
  }, [])
  const done = onClose && (
    <button type="button" className="secondary" onClick={onClose}>
      Done adding lines
    </button>
  )
  if (!book) {
    return (
      <div className="stack">
        <p className="status">Loading the opening list…</p>
        {done}
      </div>
    )
  }
  const options = lineOptions(book, slot, query).filter((l) => !exclude.includes(l.pgn))
  return (
    <div className="stack">
      {done}
      <label className="field">
        <span>Search the opening list</span>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Italian, Caro-Kann, London" />
      </label>
      <ul className="line-options">
        {options.map((l) => (
          <li key={l.pgn}>
            <div>
              <strong>{l.name}</strong> <span className="muted small">{l.eco}</span>
              <div className="small">{l.pgn}</div>
            </div>
            <button type="button" className="secondary" onClick={() => onAdd(l)}>
              Add
            </button>
          </li>
        ))}
        {options.length === 0 && <li className="muted">No lines match.</li>}
      </ul>
    </div>
  )
}

function SlotCard({
  slot,
  lines,
  suggestion,
  onChange,
  onDrill,
}: {
  slot: RepertoireSlot
  lines: RepertoireLine[] | undefined
  suggestion: SlotSuggestion
  onChange: (lines: RepertoireLine[]) => Promise<void>
  onDrill: (lines: RepertoireLine[]) => void
}) {
  const [choosing, setChoosing] = useState(false)
  const has = lines !== undefined && lines.length > 0
  const add = (line: RepertoireLine) => void onChange([...(lines ?? []), line])
  return (
    <div className="card stack">
      <h3>{SLOT_TITLE[slot]}</h3>
      {has ? (
        <>
          <ul className="line-options">
            {lines.map((l) => (
              <li key={l.pgn}>
                <div>
                  <strong>{l.name}</strong>
                  <div className="small">{l.pgn}</div>
                </div>
                <div className="line-actions">
                  <button type="button" onClick={() => onDrill([l])} aria-label={`Drill ${l.name}`}>
                    Drill
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void onChange(lines.filter((x) => x.pgn !== l.pgn))}
                    aria-label={`Remove ${l.name}`}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {lines.length > 1 && (
            <button type="button" onClick={() => onDrill(lines)}>
              Drill all {lines.length} lines
            </button>
          )}
        </>
      ) : suggestion.lines.length > 0 ? (
        <>
          <p>From your games, the lines you reach most often:</p>
          <ul className="habits">
            {suggestion.lines.map((l) => (
              <li key={l.pgn}>
                <strong>{l.name}</strong>: {l.games} games, you scored {pct(l.score)}.
                <div className="small">{l.pgn}</div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              const chosen = suggestion.lines.map(({ name, eco, pgn }) => ({ name, eco, pgn }))
              void onChange(chosen).then(() => onDrill(chosen))
            }}
          >
            Drill these lines
          </button>
        </>
      ) : (
        <p>
          Not enough games to suggest a line here: {suggestion.games} analysed{' '}
          {suggestion.games === 1 ? 'game' : 'games'}, and no named line came up twice. Choose a line to learn
          below.
        </p>
      )}
      {choosing || (!has && suggestion.lines.length === 0) ? (
        <LineChooser
          slot={slot}
          onAdd={add}
          exclude={(lines ?? []).map((l) => l.pgn)}
          // With nothing chosen and nothing suggested, the list is all there is to show.
          onClose={has || suggestion.lines.length > 0 ? () => setChoosing(false) : undefined}
        />
      ) : (
        <button type="button" className="secondary" onClick={() => setChoosing(true)}>
          {has ? 'Add another line' : 'Choose my own lines instead'}
        </button>
      )}
    </div>
  )
}

export function PracticePage({
  startEngine = startBrowserEngine,
  fetch: doFetch,
}: {
  startEngine?: () => Promise<UciEngine>
  fetch?: typeof fetch
}) {
  const store = useStore()
  const { data, error } = useAnalysed()
  const [items, setItems] = useState<PracticeItem[] | null>(null)
  const [repertoire, setRepertoire] = useState<Repertoire>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [queue, setQueue] = useState<PracticeItem[] | null>(null)
  const [position, setPosition] = useState(0)
  const [results, setResults] = useState({ solved: 0, failed: 0 })
  // An extra session (lines picked to drill now) only moves the schedule for
  // items that were due anyway, so drilling ahead doesn't skip reviews.
  const [extra, setExtra] = useState(false)
  const [lichess, setLichess] = useState<{ busy: string | null; message: string | null }>({ busy: null, message: null })
  const engine = useRef<Promise<UciEngine> | null>(null)
  // The time the overview is worked out for; refreshed after loading and sessions.
  const [now, setNow] = useState(() => new Date())

  const gameOrder = useMemo(() => {
    const sorted = [...(data?.games ?? [])].sort((a, b) => b.endTime.localeCompare(a.endTime))
    return new Map(sorted.map((g, i) => [g.url, i]))
  }, [data])

  useEffect(() => {
    if (!data) return
    let cancelled = false
    store
      .getRepertoire()
      .then(async (rep) => {
        const list = await refreshItems(store, data.moves, gameOrder, rep)
        if (!cancelled) {
          setRepertoire(rep)
          setItems(list)
          setNow(new Date())
        }
      })
      .catch((e: unknown) => !cancelled && setLoadError(e instanceof Error ? e.message : String(e)))
    return () => {
      cancelled = true
    }
  }, [store, data, gameOrder])

  useEffect(
    () => () => {
      void engine.current?.then((e) => e.terminate()).catch(() => undefined)
    },
    [],
  )

  const evaluate: MoveEvaluator = useCallback(
    async (fenAfter) => {
      engine.current ??= startEngine()
      const e = await engine.current
      const evaluation = await e.evaluate(fenAfter, ENGINE_DEPTH)
      const white = winPercent(whiteScore(evaluation, fenAfter))
      // The side to move after my move is my opponent.
      return fenAfter.split(' ')[1] === 'b' ? white : 100 - white
    },
    [startEngine],
  )

  const movesByKey = useMemo(() => new Map((data?.moves ?? []).map((m) => [`mine:${m.gameUrl}#${m.ply}`, m])), [data])
  const suggestions = useMemo(() => (data ? suggestRepertoire(data.games) : []), [data])
  const tagCounts = useMemo(() => {
    const counts = new Map<TacticTag, number>()
    for (const m of data?.moves ?? []) {
      if (m.label !== 'mistake' && m.label !== 'blunder') continue
      for (const t of m.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1)
    }
    return counts
  }, [data])

  if (error || loadError) return <p role="alert" className="error">{error ?? loadError}</p>
  if (!data || !items) return <p className="status">Loading…</p>

  function start(list: PracticeItem[], extraSession: boolean) {
    setResults({ solved: 0, failed: 0 })
    setPosition(0)
    setExtra(extraSession)
    setQueue(list)
    toTop()
  }

  function drill(slot: RepertoireSlot, lines: RepertoireLine[]) {
    // Read the latest items: lines added a moment ago are already saved.
    void store.listPracticeItems().then((all) => {
      const list = lines
        .map((l) => all.find((i) => i.key === lineKey(slot, l.pgn)))
        .filter((i): i is PracticeItem => i !== undefined)
      if (list.length > 0) start(list, true)
    })
  }

  async function record(item: PracticeItem, solved: boolean) {
    const due = isNew(item) || Date.parse(item.dueAt) <= Date.now()
    const updated = !extra || due ? review(item, solved, new Date()) : item
    if (updated !== item) {
      await store.savePracticeItems([updated])
      setItems((list) => list?.map((i) => (i.key === updated.key ? updated : i)) ?? null)
    }
    setResults((r) => (solved ? { ...r, solved: r.solved + 1 } : { ...r, failed: r.failed + 1 }))
    // A miss comes back once more at the end of this session.
    if (!solved) setQueue((q) => (q && q.filter((i) => i.key === item.key).length < 2 ? [...q, updated] : q))
  }

  async function changeSlot(slot: RepertoireSlot, lines: RepertoireLine[]) {
    const next = { ...repertoire, [slot]: lines }
    await store.saveRepertoire(next)
    setRepertoire(next)
    setItems(await refreshItems(store, data!.moves, gameOrder, next))
  }

  async function getLichessPuzzles(theme: string) {
    setLichess({ busy: theme, message: null })
    try {
      const fresh = await fetchPuzzles(theme, new Date(), doFetch ? { fetch: doFetch } : {})
      const have = new Set(items!.map((i) => i.key))
      const added = fresh.filter((i) => !have.has(i.key))
      await store.savePracticeItems(added)
      setItems(await store.listPracticeItems())
      setLichess({ busy: null, message: `Added ${added.length} ${THEME_TITLE[theme] ?? theme} puzzles.` })
    } catch (e) {
      setLichess({ busy: null, message: e instanceof Error ? e.message : String(e) })
    }
  }

  const leave = () => {
    setQueue(null)
    setNow(new Date())
    toTop()
  }

  // A practice session.
  if (queue) {
    const item = queue[position]
    if (!item) {
      return (
        <section className="stack">
          <h1>Practice</h1>
          <div className="card stack">
            <p>
              Session done: {results.solved} solved, {results.failed} missed.
            </p>
            {extra && (
              <p className="muted small">
                Extra drills only change when a line comes back if it was due or new.
              </p>
            )}
            <button type="button" onClick={leave}>
              Back to Practice
            </button>
          </div>
        </section>
      )
    }
    const move = movesByKey.get(item.key)
    const next = () => setPosition((p) => p + 1)
    return (
      <section className="stack practice-session wide">
        <h1>
          Practice <span className="muted small">{position + 1} of {queue.length}</span>
        </h1>
        {item.kind === 'line' ? (
          <DrillTrainer key={`${item.key}-${position}`} item={item} onResult={(s) => void record(item, s)} onNext={next} />
        ) : (
          <PuzzleTrainer
            key={`${item.key}-${position}`}
            item={item}
            explanation={move ? explainMove(move) : undefined}
            evaluate={evaluate}
            onResult={(s) => void record(item, s)}
            onNext={next}
          />
        )}
        <button type="button" className="secondary" onClick={leave}>
          End session
        </button>
      </section>
    )
  }

  const ready = sessionQueue(items, now)
  const nextDue = items
    .filter((i) => !isNew(i))
    .map((i) => Date.parse(i.dueAt))
    .filter((t) => t > now.getTime())
    .sort((a, b) => a - b)[0]
  const themes = themesFor(tagCounts).slice(0, 4)

  return (
    <section className="stack">
      <h1>Practice</h1>
      {data.games.length === 0 && (
        <div className="card">
          <p>
            Analyse some games on the <Link to="/sync">Sync</Link> page first: puzzles come from your own mistakes.
          </p>
        </div>
      )}

      <div className="card stack">
        <h2>Today</h2>
        {ready.length > 0 ? (
          <>
            <p>
              {ready.length} to practise now ({ready.filter(isNew).length} new).
            </p>
            <button
              type="button"
              onClick={() => start(ready, false)}
            >
              Start practice
            </button>
          </>
        ) : (
          <p>
            Nothing due right now.
            {nextDue ? ` Next review: ${new Date(nextDue).toLocaleString()}.` : ''}
          </p>
        )}
        <p className="muted small">
          Solved items come back after 1, 3, 7, 16 and 35 days; missed ones come back the same session. Up to 10 new
          items a day.
        </p>
      </div>

      <div className="card stack">
        <h2>Puzzles from your games</h2>
        <p>Positions where you made a mistake or blunder: find the better move.</p>
        <Counts items={items} kind="mine" />
      </div>

      <div className="card stack">
        <h2>Lichess puzzles</h2>
        <p>Easy Lichess puzzles on the tactics you miss most. No Lichess sign-in needed.</p>
        <div className="theme-buttons">
          {[...themes.map((t) => t.theme), ...(themes.some((t) => t.theme === 'mateIn1') ? [] : ['mateIn1'])].map(
            (theme) => {
              const count = themes.find((t) => t.theme === theme)?.count
              return (
                <button
                  key={theme}
                  type="button"
                  className="secondary"
                  disabled={lichess.busy !== null}
                  onClick={() => void getLichessPuzzles(theme)}
                >
                  {lichess.busy === theme ? 'Fetching…' : `Get 10: ${THEME_TITLE[theme] ?? theme}`}
                  {count ? ` (${count} of your mistakes)` : ''}
                </button>
              )
            },
          )}
        </div>
        {lichess.message && <p role="status">{lichess.message}</p>}
        <Counts items={items} kind="lichess" />
      </div>

      <div className="stack">
        <h2>Opening repertoire</h2>
        <p className="muted small">
          Lines to drill, per colour. Suggestions come from the named lines your analysed games reach most often.
        </p>
        {SLOTS.map((slot) => (
          <SlotCard
            key={slot}
            slot={slot}
            lines={repertoire[slot]}
            suggestion={suggestions.find((s) => s.slot === slot)!}
            onChange={(lines) => changeSlot(slot, lines)}
            onDrill={(lines) => drill(slot, lines)}
          />
        ))}
        <Counts items={items} kind="line" />
      </div>
    </section>
  )
}
