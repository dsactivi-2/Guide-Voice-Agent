const studioCards = [
  {
    title: "Agent Builder",
    copy: "Prompt, persona, tool permissions, voice defaults, and outcome schema for the active runtime.",
    items: [
      "German voice runtime with short-form outbound answers",
      "Prompt version, persona, and tool allow-list",
      "Outcome schema aligned to B2B and B2C closing flows"
    ]
  },
  {
    title: "Generate Agent from Video",
    copy: "Reserve the studio path that turns a closer video into a draft persona, prompt, and sales flow.",
    items: [
      "Video upload and transcript extraction placeholder",
      "Persona, objection, and CTA pattern draft generation",
      "Review path before publishing a new agent version"
    ]
  },
  {
    title: "Test Console",
    copy: "Exercise guardrails, sample calls, tool behavior, and version comparisons before campaign assignment.",
    items: [
      "Sample outbound conversation playback",
      "Guardrail and tool-call inspection",
      "Version-to-version comparison before activation"
    ]
  },
  {
    title: "Session Blueprint",
    copy: "Preview how the current agent config resolves into a Telnyx plus OpenAI call session before it touches the live campaign queue.",
    items: [
      "Attached workflow IDs",
      "Resolved transport, model, voice, and caller number",
      "Required secret coverage for session start"
    ]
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
            <ul className="list-copy">
              {card.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </>
  );
}
