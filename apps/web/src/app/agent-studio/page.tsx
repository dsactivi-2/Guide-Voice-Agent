const studioCards = [
  {
    title: "Agent Builder",
    copy: "Prompt, persona, tool permissions, voice defaults, and outcome schema for the active runtime."
  },
  {
    title: "Generate Agent from Video",
    copy: "Reserve the studio path that turns a closer video into a draft persona, prompt, and sales flow."
  },
  {
    title: "Test Console",
    copy: "Exercise guardrails, sample calls, tool behavior, and version comparisons before campaign assignment."
  }
];

export default function AgentStudioPage() {
  return (
    <>
      <section className="hero">
        <h1>Agent Studio</h1>
        <p className="list-copy">
          Build and validate the German outbound voice agent runtime before it is attached to live
          B2B or B2C campaigns.
        </p>
      </section>
      <section className="grid">
        {studioCards.map((card) => (
          <article key={card.title} className="card">
            <h2>{card.title}</h2>
            <p>{card.copy}</p>
          </article>
        ))}
      </section>
    </>
  );
}
