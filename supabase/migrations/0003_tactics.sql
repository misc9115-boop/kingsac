-- Phase 4: tactic tags.
-- Their best answer to my move (SAN), which the tactic checks read.
alter table public.moves
  add column reply_line text[];

-- Which version of the analysis code produced a game's analysis; the app
-- re-analyses games made by older versions.
alter table public.games
  add column analysis_version integer;
