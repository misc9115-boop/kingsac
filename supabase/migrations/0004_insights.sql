-- Phase 5: per-game insights (opening match, opening-principle flags,
-- best/worst score, endgame start, clock), worked out at analysis time.
alter table public.games
  add column insights jsonb;
