const cards = [
  {
    title: "Shared Core",
    copy: "Projects, campaigns, leads, calls, QA, compliance, and settings in one operator surface."
  },
  {
    title: "Voice Layer",
    copy: "Telnyx + OpenAI Realtime/SIP integration will land on top of a stable phase-0 runtime."
  },
  {
    title: "Sales Layers",
    copy: "B2B and B2C will diverge by flow type and playbooks, not by separate products."
  }
];

export default function DashboardPage() {
  return (
    <>
      <section className="hero">
        <h1>VoiceSales OS Foundation</h1>
        <p>
          Phase 0 establishes the modular monorepo, runtime, data model, and operator shell needed
          before real outbound calling, workflows, and B2B/B2C sales logic are added.
        </p>
      </section>
      <section className="grid">
        {cards.map((card) => (
          <article key={card.title} className="card">
            <h2>{card.title}</h2>
            <p>{card.copy}</p>
          </article>
        ))}
      </section>
    </>
  );
}
