// Screens that later phases fill in. Each says what it will hold and when.

function ComingSoon({ title, phase, children }: { title: string; phase: number; children: string }) {
  return (
    <section>
      <h1>{title}</h1>
      <div className="card">
        <p>{children}</p>
        <p className="muted">Arrives in phase {phase}.</p>
      </div>
    </section>
  )
}

export function Dashboard() {
  return (
    <ComingSoon title="Dashboard" phase={7}>
      Your top three weaknesses ranked by cost, one tip each, your record per time control
      and the trend since last month.
    </ComingSoon>
  )
}

export function Sync() {
  return (
    <ComingSoon title="Sync and analyze" phase={2}>
      Fetch your latest Blitz, Rapid and Daily games from chess.com and analyze them with
      Stockfish. Best run on a laptop.
    </ComingSoon>
  )
}

export function Games() {
  return (
    <ComingSoon title="Games" phase={4}>
      Review each game on a board with an evaluation graph, your mistakes marked and the
      better move explained.
    </ComingSoon>
  )
}

export function Openings() {
  return (
    <ComingSoon title="Openings" phase={5}>
      The openings you play as White and Black, your results in each, where you usually go
      wrong, live stats from the Lichess explorer and a suggested repertoire.
    </ComingSoon>
  )
}

export function Practice() {
  return (
    <ComingSoon title="Practice" phase={6}>
      Puzzles built from your own blunders, extra Lichess puzzles for your weakest tactics,
      and opening drills, all with spaced repetition.
    </ComingSoon>
  )
}

export function Progress() {
  return (
    <ComingSoon title="Progress" phase={7}>
      Weekly charts of blunders per game, cost by category, time trouble and opening results.
    </ComingSoon>
  )
}
