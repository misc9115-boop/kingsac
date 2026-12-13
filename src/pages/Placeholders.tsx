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

export function Progress() {
  return (
    <ComingSoon title="Progress" phase={7}>
      Weekly charts of blunders per game, cost by category, time trouble and opening results.
    </ComingSoon>
  )
}
