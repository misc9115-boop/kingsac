import type { TimeClass } from '../data/types'
import { GROUP_TEXT, GROUP_TIME_TIP, type WeaknessGroup } from '../insights/weaknesses'

// Extra lines for the tips that aren't about one kind of tactical mistake.
const OTHER_NOTES: Record<string, Record<TimeClass, string>> = {
  'opening-principles': {
    blitz: 'In Blitz, play the same few openings every game so the first moves are quick and familiar.',
    rapid: 'In Rapid, use a few seconds on each opening move to check it develops a piece, castles or fights for the centre.',
    daily: 'In Daily, check each opening move against the principles before you send it: develop, castle, fight for the centre.',
  },
  endgames: {
    blitz: 'In Blitz, when you are clearly winning, trade pieces and keep it simple rather than hunting for the fastest win.',
    rapid: 'In Rapid, when you are winning, look at all of your opponent\'s checks and captures before each move.',
    daily: 'In Daily, before trading into a pawn ending, count the squares to see who wins the race.',
  },
  clock: {
    blitz: 'In Blitz, play the opening moves you know quickly so you have time left for the middlegame and endgame.',
    rapid: 'In Rapid, spend your time on moves where something is attacked or can be taken, and move faster when nothing is.',
    daily: 'Daily games give days per move, so the clock rarely matters: just keep an eye on the deadline when you are busy.',
  },
}

export function timeNote(tipId: string, timeClass: TimeClass): string | null {
  const group = (Object.keys(GROUP_TEXT) as WeaknessGroup[]).find((g) => GROUP_TEXT[g].tipId === tipId)
  if (group) return GROUP_TIME_TIP[group][timeClass]
  return OTHER_NOTES[tipId]?.[timeClass] ?? null
}
