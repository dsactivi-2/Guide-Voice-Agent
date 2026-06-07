const sections = [
  {
    title: "Telephony / Providers",
    copy: "Configure Telnyx connections, outbound voice profiles, routing defaults, spend controls, and provider health."
  },
  {
    title: "API Keys & Secrets",
    copy: "Manage OpenAI and Telnyx credentials, secret scope, validation state, and rotation readiness."
  },
  {
    title: "API / Webhooks / Integrations",
    copy: "Prepare outbound event delivery, workflow hooks, and integration contracts before CRM adapters arrive."
  },
  {
    title: "Workflows & Automations",
    copy: "Model retry, callback, DNC, and outcome-driven actions on top of the shared campaign core."
  }
];

export default function SettingsPage() {
  return (
    <>
      <section className="hero">
        <h1>Settings</h1>
        <p className="list-copy">
          Phase 1 extends the platform with provider, secret, workflow, and webhook controls for
          the voice core.
        </p>
      </section>
      <section className="grid">
        {sections.map((section) => (
          <article key={section.title} className="card">
            <h2>{section.title}</h2>
            <p>{section.copy}</p>
          </article>
        ))}
      </section>
    </>
  );
}
