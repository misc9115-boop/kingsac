import { UciEngine, type EngineTransport } from './uci'

// The lite single-threaded Stockfish 19 build. It needs no special headers
// (no cross-origin isolation), so it runs on any static host.
export const ENGINE_URL = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`

export function workerTransport(url = ENGINE_URL): EngineTransport {
  const worker = new Worker(url)
  return {
    post: (command) => worker.postMessage(command),
    onLine: (listener) => {
      worker.addEventListener('message', (e: MessageEvent) => {
        if (typeof e.data === 'string') listener(e.data)
      })
    },
    onError: (listener) => {
      worker.addEventListener('error', (e: ErrorEvent) => {
        listener(new Error(e.message || 'The chess engine failed to load.'))
      })
    },
    terminate: () => worker.terminate(),
  }
}

export async function startBrowserEngine(): Promise<UciEngine> {
  const engine = new UciEngine(workerTransport())
  await engine.init()
  return engine
}
