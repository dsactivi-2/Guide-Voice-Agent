const sections = [
  {
    title: "Telephony / Providers",
    copy: "Configure Telnyx connections, outbound voice profiles, routing defaults, spend controls, and provider health.",
    items: [
      "SIP connection and outbound profile mapping",
      "Default caller number, concurrent call ceiling, daily spend cap",
      "Provider diagnostics and degraded-state visibility"
    ]
  },
  {
    title: "API Keys & Secrets",
    copy: "Manage OpenAI, Telnyx, and webhook credentials, secret scope, validation state, and rotation readiness.",
    items: [
      "Platform and project secret scopes",
      "Missing, valid, invalid, expiring, and rotated states",
      "Webhook shared secret reserved for outbound event signing"
    ]
  },
  {
    title: "API / Webhooks / Integrations",
    copy: "Prepare outbound event delivery, workflow hooks, and integration contracts before CRM adapters arrive.",
    items: [
      "Endpoint registry for campaign and call lifecycle events",
      "Bearer and header-based auth options",
      "Delivery contracts ready before CRM adapters land"
    ]
  },
  {
    title: "Workflows & Automations",
    copy: "Model retry, callback, DNC, and outcome-driven actions on top of the shared campaign core.",
    items: [
      "No-answer retry and callback scheduling",
      "DNC and lead-status transitions",
      "Webhook delivery as a downstream action"
    ]
  },
  {
    title: "Session Blueprint Validation",
    copy: "Assemble the Telnyx carrier plan, OpenAI runtime, required secrets, and workflow attachments before a live outbound session starts.",
    items: [
      "Blueprint checks for required provider secrets",
      "Model, voice, transport, and from-number coherence",
      "Workflow attachment preview before queue assignment"
    ]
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
            <ul className="list-copy">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </>
  );
}
