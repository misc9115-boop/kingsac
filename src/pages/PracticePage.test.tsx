import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { analyzeGame } from '../analysis/analyzeGame'
import { toGameRecord } from '../chesscom/convert'
import { DrillTrainer } from '../components/DrillTrainer'
import { PuzzleTrainer } from '../components/PuzzleTrainer'
import { StoreContext } from '../data/context'
import type { DataStore } from '../data/store'
import type { UciEngine } from '../engine/uci'
import { loadBook } from '../openings/book'
import { drillLine } from '../practice/repertoire'
import { newItem } from '../practice/schedule'
import { chessComGame, memoryStore } from '../test/fakes'
import { fakeEngine } from '../test/fakeEngine'
import { PracticePage } from './PracticePage'

// The real board needs layout APIs jsdom lacks: show the position as text and
// take moves typed as UCI.
vi.mock('react-chessboard', () => ({
  Chessboard: ({
    options,
  }: {
    options: { position: string; onPieceDrop?: (a: { sourceSquare: string; targetSquare: string }) => boolean }
  }) => (
    <div>
      <div data-testid="board">{options.position}</div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const input = e.currentTarget.elements.namedItem('move') as HTMLInputElement
          options.onPieceDrop?.({ sourceSquare: input.value.slice(0, 2), targetSquare: input.value.slice(2, 4) })
          input.value = ''
        }}
      >
        <input name="move" aria-label="Move" />
        <button type="submit">Play</button>
      </form>
    </div>
  ),
}))

const BEFORE_NF6 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
const AFTER_NF6 = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'

// The sample game from Black's side: 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#.
async function analysedStore(urls = ['g1']) {
  const store = memoryStore()
  for (const url of urls) {
    const result = toGameRecord(chessComGame({ url }), 'rival')
    if (!result.ok) throw new Error(result.reason)
    await store.addGames([result.game])
    const engine = fakeEngine({
      [BEFORE_NF6]: { score: { cp: -50, mate: null }, bestMove: 'g7g6', pv: ['g7g6', 'h5f3'] },
      [AFTER_NF6]: { score: { cp: null, mate: 1 }, bestMove: 'h5f7', pv: ['h5f7'] },
    })
    const { analysis, moves } = await analyzeGame(result.game, engine, { depth: 10, book: await loadBook() })
    await store.saveAnalysis(analysis, moves)
  }
  return store
}

function renderPractice(store: DataStore, props: Parameters<typeof PracticePage>[0] = {}) {
  render(
    <MemoryRouter>
      <StoreContext.Provider value={store}>
        <PracticePage {...props} />
      </StoreContext.Provider>
    </MemoryRouter>,
  )
}

async function play(uci: string) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Move'), uci)
  await user.click(screen.getByRole('button', { name: 'Play' }))
}

describe('PracticePage', () => {
  it('turns my blunder into a puzzle and records the answer', async () => {
    const store = await analysedStore()
    renderPractice(store)
    expect(await screen.findByText('1 to practise now (1 new).')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start practice' }))
    expect(screen.getByTestId('board')).toHaveTextContent(BEFORE_NF6)
    expect(screen.getByText(/In your game you played/)).toHaveTextContent('Nf6')

    await play('g7g6')
    expect(await screen.findByText('Correct!')).toBeInTheDocument()
    expect(screen.getByText('Blunder: allowed a checkmate')).toBeInTheDocument()
    const [item] = await store.listPracticeItems()
    expect(item).toMatchObject({ key: 'mine:g1#6', box: 1, solved: 1 })

    await userEvent.setup().click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Session done: 1 solved, 0 missed.')).toBeInTheDocument()
  })

  function engineSaying(cp: number) {
    const evaluate = vi.fn(async () => ({ score: { cp, mate: null }, bestMove: 'a2a3', pv: ['a2a3'], depth: 12 }))
    const startEngine = vi.fn(async () => ({ evaluate, terminate: vi.fn() }) as unknown as UciEngine)
    return { evaluate, startEngine }
  }

  it('accepts another move the engine finds about as good', async () => {
    // Before Nf6 the stub engine gave Black 45% (-50 cp). After 3...Qe7 it
    // says White +30, so Black keeps 47%: no worse.
    const { evaluate, startEngine } = engineSaying(30)
    renderPractice(await analysedStore(), { startEngine })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Start practice' }))
    await play('d8e7')
    expect(await screen.findByText(/Good move: it keeps the position about as strong/)).toHaveTextContent(
      "The engine's first choice was g6.",
    )
    expect(evaluate).toHaveBeenCalledWith('r1b1kbnr/ppppqppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 12)
  })

  it('counts a clearly worse move as a miss and brings it back', async () => {
    // White +300 after 3...Qe7 leaves Black about 25%.
    const { startEngine } = engineSaying(300)
    const store = await analysedStore()
    renderPractice(store, { startEngine })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Start practice' }))
    await play('d8e7')
    expect(await screen.findByText(/Not this time\. The best move was/)).toHaveTextContent('Not this time. The best move was g6.')
    expect((await store.listPracticeItems())[0]).toMatchObject({ box: 0, lastResult: 'failed' })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
  })

  it('says when there are too few games to suggest a line, and lets me choose one', async () => {
    const store = await analysedStore()
    renderPractice(store)
    const card = (await screen.findByRole('heading', { name: 'As Black against 1.d4' })).closest('.card') as HTMLElement
    expect(within(card).getByText(/Not enough games to suggest a line here: 0 analysed games/)).toBeInTheDocument()
    const user = userEvent.setup()
    await user.type(await within(card).findByLabelText('Search the opening list'), 'Slav Defense')
    await user.click(within(card).getAllByRole('button', { name: 'Add' })[0])
    expect(await within(card).findByRole('button', { name: /^Remove / })).toBeInTheDocument()
    expect((await store.getRepertoire()).black_d4?.[0].pgn).toBe('1. d4 d5 2. c4 c6')
    expect((await store.listPracticeItems()).some((i) => i.kind === 'line')).toBe(true)

    // Once a line is chosen the list closes; "Add another line" opens it and "Done adding lines" closes it.
    expect(within(card).queryByLabelText('Search the opening list')).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Drill Slav Defense' })).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Add another line' }))
    expect(within(card).getByLabelText('Search the opening list')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Done adding lines' }))
    expect(within(card).queryByLabelText('Search the opening list')).not.toBeInTheDocument()
  })
})

describe('Drilling repertoire lines', () => {
  it('starts drilling a line straight away from its Drill button', async () => {
    const store = await analysedStore()
    await store.saveRepertoire({ black_d4: [{ name: 'Slav Defense', eco: 'D10', pgn: '1. d4 d5 2. c4 c6' }] })
    renderPractice(store)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Drill Slav Defense' }))
    expect(await screen.findByRole('heading', { name: /Practice\s*1 of 1/ })).toBeInTheDocument()
    await screen.findByText('d4')
    await play('d7d5')
    await screen.findByText('d4 d5 c4')
    await play('c7c6')
    expect(await screen.findByText('Line complete with no mistakes.')).toBeInTheDocument()
    // A new line's first drill counts towards its schedule.
    const item = (await store.listPracticeItems()).find((i) => i.kind === 'line')!
    expect(item.attempts).toBe(1)
    expect(item.box).toBe(1)
  })

  it("doesn't move a line's schedule when it is drilled before it is due", async () => {
    const store = await analysedStore()
    const line = { name: 'Slav Defense', eco: 'D10', pgn: '1. d4 d5 2. c4 c6' }
    await store.saveRepertoire({ black_d4: [line] })
    const dueAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString()
    await store.savePracticeItems([
      { ...newItem({ key: 'line:black_d4:1. d4 d5 2. c4 c6', kind: 'line', line: drillLine('black_d4', line) }, new Date()), attempts: 2, solved: 2, box: 2, dueAt },
    ])
    renderPractice(store)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Drill Slav Defense' }))
    await screen.findByText('d4')
    await play('d7d5')
    await screen.findByText('d4 d5 c4')
    await play('c7c6')
    expect(await screen.findByText('Line complete with no mistakes.')).toBeInTheDocument()
    const item = (await store.listPracticeItems()).find((i) => i.kind === 'line')!
    expect(item.dueAt).toBe(dueAt)
    expect(item.attempts).toBe(2)
  })

  it('"Drill these lines" saves the suggested lines and starts drilling them', async () => {
    const store = await analysedStore(['g1', 'g2'])
    renderPractice(store)
    const card = (await screen.findByRole('heading', { name: 'As Black against 1.e4' })).closest('.card') as HTMLElement
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Drill these lines' }))
    expect(await screen.findByRole('heading', { name: /Practice\s*1 of 1/ })).toBeInTheDocument()
    expect((await store.getRepertoire()).black_e4).toHaveLength(1)
  })
})

describe('DrillTrainer', () => {
  it('plays the other side and takes back a wrong move', async () => {
    const item = newItem(
      { key: 'line', kind: 'line', line: drillLine('black_e4', { name: 'Caro-Kann Defense', eco: 'B10', pgn: '1. e4 c6 2. d4 d5' }) },
      new Date(),
    )
    const onResult = vi.fn()
    render(<DrillTrainer item={item} onResult={onResult} onNext={vi.fn()} />)
    expect(await screen.findByText('e4')).toBeInTheDocument()
    await play('e7e5')
    expect(screen.getByRole('status')).toHaveTextContent('The line plays c6 here')
    await play('c7c6')
    expect(await screen.findByText('e4 c6 d4')).toBeInTheDocument()
    await play('d7d5')
    expect(await screen.findByText('Line complete, with 1 miss.')).toBeInTheDocument()
    expect(onResult).toHaveBeenCalledWith(false)
  })
})

describe('PuzzleTrainer with a Lichess puzzle', () => {
  it('plays their reply and needs every move of the line', async () => {
    // Lichess's documented example 8fcPS, the position after its game's 26...Rxg4.
    const fen = 'r5q1/2p2p1k/bp1p1p2/p2P1P2/2P1PbrP/6R1/PP2Q1P1/1K5R w - - 0 27'
    const item = newItem(
      {
        key: 'lichess:8fcPS',
        kind: 'lichess',
        puzzle: { fen, lastMove: 'g7g4', solution: ['g3g4', 'g8h8', 'g4f4'], themes: ['fork', 'crushing'], rating: 1080 },
      },
      new Date(),
    )
    const onResult = vi.fn()
    render(
      <MemoryRouter>
        <PuzzleTrainer item={item} onResult={onResult} onNext={vi.fn()} />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Lichess puzzle, rated 1080/)).toBeInTheDocument()
    await play('g3g4')
    expect(screen.queryByText('Correct!')).toBeNull()
    // Their reply ...Qh8 comes by itself.
    await screen.findByText((_, el) => el?.getAttribute('data-testid') === 'board' && el.textContent!.startsWith('r6q/'))
    await play('g4f4')
    expect(await screen.findByText('Correct!')).toBeInTheDocument()
    expect(screen.getByText('Themes: Forks, Crushing')).toBeInTheDocument()
    expect(onResult).toHaveBeenCalledWith(true)
  })
})
