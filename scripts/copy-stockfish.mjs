// Copies the Stockfish engine (lite, single-threaded build) from node_modules
// into public/stockfish so Vite serves it next to the app. Runs before dev,
// build and preview. The engine is GPL-3.0; its licence is copied with it.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pkgDir = dirname(require.resolve('stockfish/package.json'))
const outDir = join(import.meta.dirname, '..', 'public', 'stockfish')
mkdirSync(outDir, { recursive: true })

for (const [from, to] of [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['Copying.txt', 'COPYING.txt'],
]) {
  copyFileSync(join(pkgDir, from), join(outDir, to))
}
console.log(`Stockfish copied to ${outDir}`)
