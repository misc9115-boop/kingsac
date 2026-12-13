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
