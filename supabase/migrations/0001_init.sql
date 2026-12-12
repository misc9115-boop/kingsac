-- kingsac initial schema.
-- Run once in the Supabase SQL Editor (or with `supabase db push`).
--
-- Every table carries user_id and has Row Level Security on, with a single
-- policy: a signed-in user can read and write only their own rows. The
-- publishable key in the browser can therefore reach nothing on its own.

-- ---------------------------------------------------------------------------
-- settings: one row per user
-- ---------------------------------------------------------------------------
create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  chesscom_username text,
  games_per_control integer not null default 100
    check (games_per_control between 1 and 500),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- games: one row per chess.com game
-- ---------------------------------------------------------------------------
create table public.games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url text not null,
  time_class text not null check (time_class in ('blitz', 'rapid', 'daily')),
  time_control text not null,
  end_time timestamptz not null,
  rated boolean not null default true,
  my_color text not null check (my_color in ('white', 'black')),
  my_rating integer,
  opp_name text not null,
  opp_rating integer,
  result text not null check (result in ('win', 'draw', 'loss')),
  termination text not null,
  eco text,
  opening_name text,
  pgn text not null,
  move_count integer not null default 0,
  analyzed_at timestamptz,
  engine_version text,
  depth integer,
  created_at timestamptz not null default now(),
  unique (user_id, url)
);
create index games_user_class_time on public.games (user_id, time_class, end_time desc);

-- ---------------------------------------------------------------------------
-- moves: one row per half-move I played
-- Evaluations are from my side: positive = good for me.
-- ---------------------------------------------------------------------------
create table public.moves (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  ply integer not null check (ply > 0),
  san text not null,
  fen_before text not null,
  eval_before_cp integer,
  eval_after_cp integer,
  mate_before integer,
  mate_after integer,
  best_move text,
  best_line text[],
  win_before real check (win_before between 0 and 100),
  win_after real check (win_after between 0 and 100),
  cost real,
  label text check (label in ('best', 'good', 'inaccuracy', 'mistake', 'blunder')),
  phase text check (phase in ('opening', 'middlegame', 'endgame')),
  clock_left_ms integer,
  time_spent_ms integer,
  unique (game_id, ply)
);
create index moves_user_label on public.moves (user_id, label);

-- ---------------------------------------------------------------------------
-- mistakes: one row per inaccuracy, mistake or blunder
-- Explanations are rebuilt from tags + facts, never stored as text.
-- ---------------------------------------------------------------------------
create table public.mistakes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  move_id bigint not null unique references public.moves (id) on delete cascade,
  tags text[] not null default '{}',
  facts jsonb not null default '{}'
);
create index mistakes_user_tags on public.mistakes using gin (tags);

-- ---------------------------------------------------------------------------
-- puzzles: from my blunders, or from the Lichess puzzle database
-- ---------------------------------------------------------------------------
create table public.puzzles (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('mine', 'lichess')),
  mistake_id bigint references public.mistakes (id) on delete cascade,
  lichess_id text,
  themes text[] not null default '{}',
  rating integer,
  fen text not null,
  solution text[] not null,
  interval_days integer not null default 0,
  due_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_result text check (last_result in ('solved', 'failed')),
  check (
    (source = 'mine' and mistake_id is not null)
    or (source = 'lichess' and lichess_id is not null)
  ),
  unique (user_id, lichess_id)
);
create index puzzles_user_due on public.puzzles (user_id, due_at);

-- ---------------------------------------------------------------------------
-- repertoire_lines and drill_reviews: opening drills
-- ---------------------------------------------------------------------------
create table public.repertoire_lines (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  color text not null check (color in ('white', 'black')),
  name text not null,
  moves text[] not null,
  source text not null check (source in ('suggested', 'mine'))
);

create table public.drill_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  line_id bigint not null unique references public.repertoire_lines (id) on delete cascade,
  interval_days integer not null default 0,
  due_at timestamptz not null default now(),
  last_result text check (last_result in ('solved', 'failed'))
);

-- ---------------------------------------------------------------------------
-- sync_state: import progress, one row per user
-- done_months lists closed archive months ("YYYY/MM") already imported.
-- ---------------------------------------------------------------------------
create table public.sync_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  done_months text[] not null default '{}',
  last_synced_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Row Level Security: owner-only access on every table
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'games', 'moves', 'mistakes', 'puzzles',
    'repertoire_lines', 'drill_reviews', 'sync_state'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "Owner can do everything" on public.%I
         for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)',
      t
    );
  end loop;
end
$$;
