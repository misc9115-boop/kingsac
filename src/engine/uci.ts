// A small UCI client. It talks to Stockfish through a transport, so the same
// code drives the browser Web Worker and, in tests, the engine under Node.

export interface EngineTransport {
  post(command: string): void
  // Called with every line the engine prints.
  onLine(listener: (line: string) => void): void
  // Called if the engine fails (for example, the .wasm file did not load).
  onError(listener: (error: Error) => void): void
  terminate(): void
}

// A score from the point of view of the side to move. Exactly one of cp and
// mate is set. mate > 0: side to move mates in `mate`; mate < 0: it gets
// mated; mate 0: it is checkmated now.
export interface Score {
  cp: number | null
  mate: number | null
}

export interface Evaluation {
  score: Score
  bestMove: string | null // UCI, e.g. "e2e4"; null when there is no legal move
  pv: string[] // UCI moves, best line
  depth: number
}

// Any failure of the engine itself (as opposed to a bad position or game).
export class EngineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EngineError'
  }
}

interface InfoLine {
  depth: number
  score: Score
  bound: boolean
  pv: string[]
  multipv: number
}

export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith('info ')) return null
  const t = line.split(/\s+/)
  let depth: number | null = null
  let score: Score | null = null
  let bound = false
  let pv: string[] = []
  let multipv = 1
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth':
        depth = Number(t[++i])
        break
      case 'multipv':
        multipv = Number(t[++i])
        break
      case 'score': {
        const kind = t[++i]
        const value = Number(t[++i])
        score = kind === 'mate' ? { cp: null, mate: value } : { cp: value, mate: null }
        break
      }
      case 'lowerbound':
      case 'upperbound':
        bound = true
        break
      case 'pv':
        pv = t.slice(i + 1)
        i = t.length
        break
    }
  }
  if (depth === null || score === null) return null
  return { depth, score, bound, pv, multipv }
}

interface Waiter {
  test: (line: string) => boolean
  resolve: () => void
  reject: (error: Error) => void
}

export class UciEngine {
  name: string | null = null
  private waiter: Waiter | null = null
  private infoListener: ((info: InfoLine) => void) | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private failure: EngineError | null = null
  private transport: EngineTransport

  constructor(transport: EngineTransport) {
    this.transport = transport
    transport.onLine((line) => this.handleLine(line))
    transport.onError((error) => this.fail(new EngineError(error.message)))
  }

  // Starts the engine; resolves once it is ready for positions.
  init(): Promise<void> {
    return this.enqueue(async () => {
      await this.sendAndWait('uci', (l) => l === 'uciok')
      await this.sendAndWait('isready', (l) => l === 'readyok')
    })
  }

  // Searches one position to a fixed depth.
  evaluate(fen: string, depth: number): Promise<Evaluation> {
    return this.enqueue(async () => {
      let last: InfoLine | null = null
      this.infoListener = (info) => {
        if (info.multipv === 1 && !info.bound) last = info
      }
      let bestMove: string | null = null
      try {
        this.transport.post(`position fen ${fen}`)
        await this.sendAndWait(`go depth ${depth}`, (l) => {
          if (!l.startsWith('bestmove')) return false
          const move = l.split(/\s+/)[1]
          bestMove = move && move !== '(none)' ? move : null
          return true
        })
      } finally {
        this.infoListener = null
      }
      const info = last as InfoLine | null
      if (!info) throw new EngineError(`The engine gave no score for ${fen}`)
      return { score: info.score, bestMove, pv: info.pv, depth: info.depth }
    })
  }

  // Tells the engine a new, unrelated game starts (clears its hash table).
  newGame(): Promise<void> {
    return this.enqueue(async () => {
      this.transport.post('ucinewgame')
      await this.sendAndWait('isready', (l) => l === 'readyok')
    })
  }

  terminate() {
    this.fail(new EngineError('The engine was stopped.'))
    this.transport.terminate()
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(() => {
      if (this.failure) throw this.failure
      return task()
    })
    this.queue = run.catch(() => undefined)
    return run
  }

  private sendAndWait(command: string, test: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure)
      this.waiter = { test, resolve, reject }
      this.transport.post(command)
    })
  }

  private handleLine(line: string) {
    const trimmed = line.trim()
    if (trimmed.startsWith('id name ')) this.name = trimmed.slice('id name '.length)
    if (this.infoListener) {
      const info = parseInfo(trimmed)
      if (info) this.infoListener(info)
    }
    if (this.waiter?.test(trimmed)) {
      const { resolve } = this.waiter
      this.waiter = null
      resolve()
    }
  }

  private fail(error: EngineError) {
    if (this.failure) return
    this.failure = error
    const waiter = this.waiter
    this.waiter = null
    waiter?.reject(error)
  }
}
