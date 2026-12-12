-- Phase 3: engine analysis.
alter table public.games
  add column accuracy real check (accuracy between 0 and 100),
  -- One engine score per position (start position first), from White's
  -- side: [{"cp": 12, "mate": null}, ...]
  add column evals jsonb;

-- The move I played, in UCI form ("e2e4"), to compare with best_move.
alter table public.moves
  add column uci text;
