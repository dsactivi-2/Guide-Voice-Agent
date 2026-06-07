"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildLocalBlueprint,
  type AgentBlueprint,
  type ProviderRecord,
  type SecretRecord,
  type WorkflowRecord
} from "./control-plane-demo";
import { loadControlPlaneData } from "./control-plane-service";

export function AgentStudioWorkspace() {
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [secrets, setSecrets] = useState<SecretRecord[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [agentName, setAgentName] = useState("Closer DE");
  const [instructions, setInstructions] = useState(
    "You are a German outbound closer. Keep answers short and always push to the next sales step."
  );
  const [model, setModel] = useState("gpt-realtime");
  const [voice, setVoice] = useState("alloy");
  const [transport, setTransport] = useState<"sip" | "websocket">("sip");
  const [blueprint, setBlueprint] = useState<AgentBlueprint | null>(null);
  const [notice, setNotice] = useState(
    "Load provider, secret, and workflow data from Settings before building the session blueprint."
  );

  async function refreshControlPlane() {
    const data = await loadControlPlaneData();
    setProviders(data.providers);
    setSecrets(data.secrets);
    setWorkflows(data.workflows);
    setNotice(
      data.mode === "api"
        ? "Loaded provider and workflow data from the API control plane."
        : "API unavailable. Loaded local fallback data."
    );
  }

  useEffect(() => {
    void refreshControlPlane();
  }, []);

  const coverage = useMemo(
    () => ({
      providers: providers.length,
      validSecrets: secrets.filter((item) => item.status === "valid").length,
      workflows: workflows.length
    }),
    [providers, secrets, workflows]
  );

  function handleBuildBlueprint() {
    try {
      const next = buildLocalBlueprint({
        agentName,
        model,
        voice,
        transport,
        providers,
        secrets,
        workflows
      });
      setBlueprint(next);
      setNotice("Session blueprint ready.");
    } catch (error) {
      setBlueprint(null);
      setNotice(error instanceof Error ? error.message : "Could not build blueprint.");
    }
  }

  return (
    <>
      <section className="hero">
        <div className="hero-actions">
          <div>
            <h1>Agent Studio</h1>
            <p className="list-copy">
              Build a working outbound agent and resolve it into a concrete Telnyx plus OpenAI
              session plan.
            </p>
          </div>
          <div className="action-row">
            <a className="button secondary" href="/settings">
              Open Settings
            </a>
            <button className="button ghost" type="button" onClick={() => void refreshControlPlane()}>
              Reload Control Plane Data
            </button>
          </div>
        </div>
        <div className="status-banner" role="status">
          {notice}
        </div>
      </section>

      <section className="grid control-grid">
        <article className="card">
          <div className="card-header">
            <div>
              <h2>Agent Builder</h2>
              <p>Define the runtime personality and transport before assigning live campaigns.</p>
            </div>
            <span className="badge">Runtime</span>
          </div>
          <div className="field-grid">
            <label>
              <span>Agent Name</span>
              <input
                aria-label="Agent Name"
                value={agentName}
                onChange={(event) => setAgentName(event.target.value)}
              />
            </label>
            <label>
              <span>Model</span>
              <input aria-label="Model" value={model} onChange={(event) => setModel(event.target.value)} />
            </label>
            <label>
              <span>Voice</span>
              <select aria-label="Voice" value={voice} onChange={(event) => setVoice(event.target.value)}>
                <option value="alloy">alloy</option>
                <option value="verse">verse</option>
                <option value="marin">marin</option>
              </select>
            </label>
            <label>
              <span>Transport</span>
              <select
                aria-label="Transport"
                value={transport}
                onChange={(event) => setTransport(event.target.value as "sip" | "websocket")}
              >
                <option value="sip">sip</option>
                <option value="websocket">websocket</option>
              </select>
            </label>
            <label className="field-span">
              <span>Instructions</span>
              <textarea
                aria-label="Instructions"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                rows={6}
              />
            </label>
          </div>
          <div className="action-row">
            <button className="button primary" type="button" onClick={handleBuildBlueprint}>
              Build Session Blueprint
            </button>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Control Plane Readiness</h2>
              <p>See whether the minimum dependencies for a live outbound session are present.</p>
            </div>
            <span className="badge">Readiness</span>
          </div>
          <div className="metrics-grid">
            <div className="metric">
              <strong>{coverage.providers}</strong>
              <span>Providers</span>
            </div>
            <div className="metric">
              <strong>{coverage.validSecrets}</strong>
              <span>Valid Secrets</span>
            </div>
            <div className="metric">
              <strong>{coverage.workflows}</strong>
              <span>Workflows</span>
            </div>
          </div>
          <div className="stack-list">
            {secrets.map((item) => (
              <div key={item.name} className="stack-item">
                <strong>{item.name}</strong>
                <span className={item.status === "valid" ? "badge success" : "badge muted"}>
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Generate Agent from Video</h2>
              <p>
                The full media pipeline comes later. For now the studio exposes the slot and shows
                how the generated draft would be reviewed.
              </p>
            </div>
            <span className="badge">Drafts</span>
          </div>
          <div className="stack-list">
            <div className="stack-item">
              <strong>Expected Inputs</strong>
              <span>Sales call recording, closer training video, or objection handling clip</span>
            </div>
            <div className="stack-item">
              <strong>Generated Outputs</strong>
              <span>Persona, prompt draft, objection map, CTA pattern, and guardrail hints</span>
            </div>
          </div>
        </article>

        <article className="card blueprint-card">
          <div className="card-header">
            <div>
              <h2>Session Blueprint</h2>
              <p>
                This panel resolves the current agent config against the saved provider, secret,
                and workflow data.
              </p>
            </div>
            <span className="badge">Blueprint</span>
          </div>
          {blueprint ? (
            <div className="stack-list">
              <div className="stack-item">
                <strong>{blueprint.agentName}</strong>
                <span>
                  {blueprint.model} / {blueprint.voice} / {blueprint.transport}
                </span>
              </div>
              <div className="stack-item">
                <strong>Carrier</strong>
                <span>{blueprint.connectionId}</span>
                <span>{blueprint.outboundVoiceProfileId}</span>
              </div>
              <div className="stack-item">
                <strong>From Number</strong>
                <span>{blueprint.fromNumber}</span>
              </div>
              <div className="stack-item">
                <strong>Required Secrets</strong>
                <span>{blueprint.requiredSecrets.join(", ")}</span>
              </div>
              <div className="stack-item">
                <strong>Attached Workflows</strong>
                <span>{blueprint.workflowIds.length > 0 ? blueprint.workflowIds.join(", ") : "none"}</span>
              </div>
              <pre className="code-block">{JSON.stringify(blueprint, null, 2)}</pre>
            </div>
          ) : (
            <p className="empty-state">
              No blueprint yet. Build one after loading provider and secret data from Settings.
            </p>
          )}
        </article>
      </section>
    </>
  );
}
