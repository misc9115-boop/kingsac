// Builds src/openings/openings.json from Lichess's chess-openings dataset
// (https://github.com/lichess-org/chess-openings, CC0 / public domain).
// Usage: node scripts/build-openings.mjs <folder with a.tsv ... e.tsv>
// Output: { named: { "<EPD>": [eco, name, "1. e4 e5 ..."] }, between: ["<EPD>", ...] }
// "named" holds the position each line ends in; "between" holds the other
// positions along the lines (for example 1. e4 d5 2. exd5, on the way to the
// named 2... Qxd5), so a game is only out of the book once it leaves every line.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'

// chess.js only writes an en passant square when the capture is legal, which
// is the dataset's EPD convention.
const epd = (chess) => chess.fen().split(' ').slice(0, 4).join(' ')

const dir = process.argv[2]
if (!dir) throw new Error('Pass the folder that holds a.tsv ... e.tsv')
const named = {}
const along = new Set()
let lines = 0
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(dir, `${file}.tsv`), 'utf8').trim().split('\n').slice(1)
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t')
    const game = new Chess()
    game.loadPgn(pgn)
    const replay = new Chess()
    for (const move of game.history()) {
      replay.move(move)
      along.add(epd(replay))
    }
    // Every line reaches a different position (checked December 2026:
    // 3,865 lines, 3,865 positions); if two ever collide, keep the first.
    const key = epd(game)
    if (!(key in named)) named[key] = [eco, name, pgn]
    lines++
  }
}
const between = [...along].filter((p) => !(p in named)).sort()
const target = join(import.meta.dirname, '..', 'src', 'openings', 'openings.json')
writeFileSync(target, JSON.stringify({ named, between }))
console.log(`${lines} lines, ${Object.keys(named).length} named and ${between.length} other positions -> ${target}`)
