# kingsac

A free, personal chess coach. It pulls my recent chess.com games, finds recurring
weaknesses with Stockfish, explains them in plain English and turns my own mistakes
into practice.

- Stack: React + Vite + TypeScript, Supabase (database and login), Cloudflare Pages (hosting).
- Cost: $0, on free plans.
- Status: phase 1 of 7 (foundation: login, database, hosting, screen placeholders).

## One-time setup

### 1. Supabase (database and login)

1. Create a new project in the Supabase dashboard. Save the database password in a
   password manager; the app does not need it.
2. Open **SQL Editor**, start a new query, paste the whole of
   [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and run it.
   It creates the tables and locks every one of them to its owner (Row Level Security).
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
cp .env.example .env.local   # then fill in the two values
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run the unit tests |
| `npm run build` | Type-check and build to `dist/` |
| `npm run lint` | Lint with oxlint |

## Layout

```
src/
  auth/          login state, route guard
  components/    app shell (top bar, tab bar)
  lib/           Supabase client, env checks, settings validation
  pages/         one file per screen
supabase/
  migrations/    database schema and access rules
```
