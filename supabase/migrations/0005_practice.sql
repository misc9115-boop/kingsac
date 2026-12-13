-- Phase 6: practice. One table holds puzzles from my games, Lichess puzzles
-- and opening drills with their review state, keyed so that re-analysing a
-- game keeps progress (a puzzle from my game is "mine:<game url>#<ply>").
-- It replaces the phase 1 tables, which no code used.
drop table public.drill_reviews;
drop table public.repertoire_lines;
drop table public.puzzles;

create table public.practice_items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,
  kind text not null check (kind in ('mine', 'lichess', 'line')),
  data jsonb not null, -- the puzzle or the drill line
  box integer not null default 0,
  due_at timestamptz not null default now(),
  attempts integer not null default 0,
  solved integer not null default 0,
  last_result text check (last_result in ('solved', 'failed')),
  last_seen_at timestamptz,
  first_seen_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- The opening lines I chose or accepted, per repertoire slot.
create table public.repertoire (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  lines jsonb not null default '{}'
);

do $$
declare
  t text;
begin
  foreach t in array array['practice_items', 'repertoire']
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
