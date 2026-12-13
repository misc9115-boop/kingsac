# kingsac

A free, personal chess coach. It pulls my recent chess.com games, finds recurring
weaknesses with Stockfish, explains them in plain English and turns my own mistakes
into practice.

- Stack: React + Vite + TypeScript, Supabase (database and login), Cloudflare Pages (hosting).
- Cost: $0, on free plans.
- Status: all 7 build phases done and running in local mode. Cloud mode (Supabase) and
  hosting (Cloudflare Pages) are written for but not yet set up.

## Two modes

| Mode | When | Login | Data |
| --- | --- | --- | --- |
| Local | No Supabase settings (the default) | None | This browser's IndexedDB |
| Cloud | `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are set | Email and password | Supabase, readable from any device |

Local mode needs no accounts: clone, `npm install`, `npm run dev`. All screens read and
write through one data interface (`src/data/store.ts`), with a local implementation and a
Supabase implementation, so switching to cloud mode later needs no screen changes.

## Cloud setup (only when hosting)

### 1. Supabase (database and login)

1. Create a new project in the Supabase dashboard. Save the database password in a
   password manager; the app does not need it.
2. Open **SQL Editor** and run each file in [`supabase/migrations`](supabase/migrations)
   in order (`0001_init.sql`, `0002_analysis.sql`, `0003_tactics.sql`, ...): start a new query, paste the
   whole file, run it. They create the tables and lock every one of them to its owner
   (Row Level Security).
3. Create your login: in **Authentication**, go to **Users** and add a user with your
   email and a strong password. Mark the user as confirmed (auto-confirm) if asked.
4. Turn off sign-ups: in the Authentication settings, switch off **Allow new users to
   sign up**. After that, only your existing user can sign in.
5. Copy two values from the project's **Connect** dialog or **Settings > API Keys**:
   - the **Project URL** (`https://<something>.supabase.co`)
   - the **publishable key** (starts with `sb_publishable_`)

   Never use the **secret** key (`sb_secret_...`) or the legacy `service_role` key in
   this app: they bypass Row Level Security.

### 2. Cloudflare Pages (hosting)

1. In the Cloudflare dashboard, go to **Workers & Pages**, select **Create application**,
   continue to Pages and choose **Import an existing Git repository**.
2. Connect GitHub and select this repository, then **Begin setup**.
3. Settings:
   - Production branch: `main`
   - Build command: `npm run build`
   - Build output directory: `dist`

   A framework preset for Vite, if offered, fills in the same two values.
4. Add two environment variables (**Settings > Variables and Secrets** after the project
   exists): `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, with the values from
   Supabase step 5. They are read at build time, so redeploy after adding or changing them.
5. The site is served at `https://<project-name>.pages.dev`. Open it on your phone and
   sign in.

Node 22 is pinned in `.nvmrc`. Cloudflare Pages serves `index.html` for app routes such as
`/practice` automatically, so no redirect rules are needed.

## Local development

```bash
npm install
npm run dev                  # local mode, no accounts needed
# For cloud mode: cp .env.example .env.local and fill in the two values
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run the unit tests |
| `npm run build` | Type-check and build to `dist/` |
| `npm run lint` | Lint with oxlint |
| `CHESSCOM_LIVE_USER=<name> npx vitest run src/sync/importGames.live.test.ts` | Optional: a real import against chess.com (about 2 minutes for a full history) |

## chess.com import notes

- The app calls chess.com's public API straight from the browser (it allows that), one
  request at a time, 3 seconds apart. Closed months are imported once and never fetched
  again.
- chess.com blocks traffic that looks too heavy, or automated. A block reaches the browser
  as a failed request, so the app waits 30 then 60 seconds and retries; anything already
  imported is kept.
- Bullet games and variants are skipped. All imported Blitz, Rapid and Daily games are kept;
  analysis works on the newest N per time control.

## Engine analysis notes

- Stockfish 19 Lite (single-threaded WASM, from the `stockfish` npm package) runs in a Web
  Worker. `npm run dev`, `build` and `preview` first copy it into `public/stockfish/`
  (git-ignored) with `npm run stockfish`. It needs no special server headers.
- Each position is searched to a fixed depth (default 12). Timed in December 2026 on a
  4-core cloud machine: depth 10 takes about 7.5 ms per position, 12 about 18 ms, 14 about
  82 ms, 16 about 358 ms. In headless Chromium, 15 real games took 16-18 seconds at depth 12.
- Win%, move labels and accuracy follow Lichess's published code: win% from a logistic
  curve on centipawns (capped at ±1000, mate counts as ±1000); a move is an inaccuracy,
  mistake or blunder when it drops the mover's win% by 5, 10 or 15 points; game accuracy
  is Lichess's weighted-plus-harmonic mean. Game phases use Lichess's Divider rule.
- Each inaccuracy, mistake and blunder gets tags from board checks on the engine's lines
  (`src/analysis/tactics.ts`): hung piece or bad trade, allowed or missed mate (and back-rank
  mates), forks, pins, skewers, free material, and material won or lost over the engine's
  line. Explanations (`src/analysis/explain.ts`) are templates filled with those facts.
  Material is counted in the usual points: pawn 1, knight or bishop 3, rook 5, queen 9.
- When the analysis code starts storing something new, `ANALYSIS_VERSION` goes up and the
  Sync page offers to re-analyse older games.
- Openings are named with Lichess's opening list ([lichess-org/chess-openings](https://github.com/lichess-org/chess-openings),
  public domain), bundled as `src/openings/openings.json` and loaded only when games are
  analysed. A game is named after the last named position it reaches, and leaves the book
  at the first move that is on none of the list's lines. To rebuild it, download `a.tsv` to
  `e.tsv` from that repository into a folder and run
  `node scripts/build-openings.mjs <folder>`.
- Endgame and clock summaries (`src/insights/`) are counts over the analysed games:
  "clearly winning" is +3 or better for me, "level" is within one pawn, a rushed move took
  under 2 seconds and time trouble is under 10% of the starting time.
- Stockfish is GPL-3.0 (its licence ships with it as `COPYING.txt`), which is one reason
  this repository is public.

## Practice

- **Puzzles from my games**: every mistake and blunder becomes a "find a better move"
  position. The engine's move counts, and so does any other move the engine (depth 12, in
  the browser) rates within 5 win% points of it. Puzzles are keyed by game and move, so
  re-analysing keeps progress.
- **Lichess puzzles**: easy puzzles (`/api/puzzle/batch/{theme}?difficulty=easiest`, no
  sign-in) for the themes behind my most common tactic tags. The whole line has to be
  played; any mating move also counts. Not yet tried against the real Lichess.
- **Opening drills**: three slots (White, Black against 1.e4, Black against 1.d4). Each
  suggests the named lines my games reached at least twice; with too few games it says so
  and offers a search of the opening list to choose from. A drill plays the other side's
  moves and takes back a wrong move of mine. Each line has a Drill button (and each colour
  a "Drill all" button) that starts drilling at once; "Drill these lines" saves the
  suggestions and starts drilling them. "Done adding lines" closes the opening list. Drilling a line before it is due doesn't change
  when it comes back.
- **Schedule**: a Leitner schedule (`src/practice/schedule.ts`). A solved item comes back
  after 1, 3, 7, 16 and then 35 days; a missed one goes back to the start and comes up again
  in the same session. Up to 10 new items a day, taking turns between kinds.
- Pawns that reach the last rank on the practice board become queens.

## Game review

- A game is reviewed one move at a time: only the moves reached so far are shown in the
  move list and the evaluation graph. Each of my moves is explained when it comes up; an
  opponent move that raised my winning chances by 10 points or more is pointed out.
  "»" goes back to the furthest move reached, not to the end of the game. A `?ply=` link
  (from Home's worst examples) opens the game at that move.
- At the last move a summary (`src/analysis/gameSummary.ts`) lists what went well (share of
  best and good moves, phases without mistakes, a sound opening, punished opponent
  mistakes, a converted win or a comeback, the clock) and the six biggest problems: the
  three costliest mistakes first, then a thrown-away win or a loss on time, repeated kinds
  of mistake, clock trouble, and opening habits. Each links to its move and a tip.
- The coach card shows the move, its label and my winning chances before and after it;
  tiles below count my moves and mistakes so far and the time spent on the move. Under the
  board and the coach a full-width win% timeline is the way around the game: click it to
  jump, and the part not yet reached is hatched.
- Trying my own line: from any position in the review, drag or click a piece (either side)
  to play a different move. When "Show the better move" is on, the line starts from the
  position before my move instead. The game itself is not changed. Each position in the line
  is checked by Stockfish (depth 14, `src/components/useLineEval.ts`): the card shows my
  winning chances and the engine's move, which is also drawn as an arrow, and "Play the
  engine's move" plays it. The line's moves are listed and can be clicked; ← / → step
  through the line, and Esc or "Back to the game" leaves it.

## Home, Progress and Tips

- **Home** has an All / Blitz / Rapid / Daily switch drawn as clock faces with the number of
  analysed games in each, remembered in the browser and shared with Progress. A heat map
  (`src/insights/heatmap.ts`, `src/components/HeatBoard.tsx`) shows the squares where my
  mistakes and blunders most often left a piece to be taken. Home ranks my mistakes and blunders by kind (hanging pieces, missed wins,
  walking into forks, pins and skewers, mates, longer-range mistakes) by the win% points
  they cost per game, with a tip fitted to the time control, the worst example and a link
  to practice; gauges for accuracy, wins converted and errors when rushed; a strip of the
  ten latest games (bar height is accuracy, colour is the result); then endgame and clock
  summaries (no clock card for Daily).
- **Progress** shows, per time control, recent figures (the last 30 days played against
  the games before) and weekly charts of accuracy, blunders a game and time trouble, plus
  what cost most recently. Charts are plain SVG (`src/components/charts.tsx`) with a
  keyboard-friendly tooltip and a table view.
- **Tips** are short Markdown notes in `src/tips/`, linked from Home, Openings, the clock
  and endgame cards and the review explanations. Opened from Home or a review, a tip also
  shows a line for that time control (`src/tips/timeNotes.ts`).

## Look ("Night study")

A dark theme: deep slate background, ivory text, forest-green board and charts, amber for
what to look at. Text is Space Grotesk, figures and moves are JetBrains Mono; both are
bundled with the app (`@fontsource` packages), so nothing loads from a font server. The
colours are CSS variables at the top of `src/index.css`; the board colours are in
`src/components/boardTheme.ts`. On a wide screen the navigation sits in the top bar; on a
phone it is a tab bar at the bottom.

Each screen has its own way of showing its numbers:

- **Games** is a logbook grouped by day: record, average accuracy, the last ten results and
  how the losses happened at the top; per game how it ended, its length and an accuracy bar.
- **Openings** has a tile per colour with the score, then a row per opening with its score,
  a win/draw/loss bar and the win% it gives away per move; opened, pips show how many moves
  the games stay in the book. Opening habits sit beside the list.
- **Practice** shows today's session and the review boxes (how many items wait 1, 3, 7, 16
  or 35 days), then the three sources: puzzles from my games, Lichess puzzles, and the
  repertoire.
- **Progress** reads before → recent for accuracy and blunders, with the weekly charts side
  by side and a "before" mark on each cost bar.
- **Sync** is two panels side by side: the chess.com import (how full each time control is)
  and the engine analysis.

## Lichess explorer

The Openings screen can show how Lichess players rated under 1400 (Blitz and Rapid) play
the position where my games most often leave the book. Lichess's explorer needs a signed-in
token, so the app has **Connect Lichess**: the OAuth 2 PKCE flow Lichess documents, with no
app registration and no secret. The token (about a year long, no special permissions) stays
in this browser's localStorage; **Disconnect Lichess** revokes it. The redirect address is
`<site>/lichess-callback`, so it works on localhost and on the hosted site alike. The
client sends one request at a time and waits a minute after HTTP 429, as Lichess asks.

Not yet tried against the real Lichess (it could not be reached from where this was built).

## Layout

```
src/
  auth/          login state, route guard
  bootstrap/     local-mode and cloud-mode wiring
  analysis/      per-game analysis, win%, labels, phases, batch runner
  chess/         PGN and clock parsing
  chesscom/      chess.com API client and game conversion
  components/    app shell (top bar, tab bar), analysis panel
  engine/        UCI client and the Web Worker engine
  insights/      opening, endgame and clock summaries over analysed games
  lichess/       Connect Lichess (OAuth PKCE), the opening explorer and Lichess puzzles
  openings/      the opening list and opening matching
  practice/      puzzles, opening drills, repertoire and the review schedule
  data/          data interface, IndexedDB and Supabase implementations
  lib/           Supabase client, env checks, settings validation
  pages/         one file per screen
  sync/          game import
scripts/         Stockfish copy step, opening list builder
supabase/
  migrations/    database schema and access rules
```
