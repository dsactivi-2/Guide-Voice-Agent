"use client";

import { useEffect, useMemo, useState } from "react";
import { buildLocalBlueprint, type AgentBlueprint, type ProviderRecord, type SecretRecord, type WorkflowRecord } from "./control-plane-demo";
import { loadControlPlaneData } from "./control-plane-service";
import {
  runTestConsoleCall,
  type RuntimeCallRecord
} from "./voice-runtime-service";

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
  const [testTargetNumber, setTestTargetNumber] = useState("+491701234567");
  const [testOutcome, setTestOutcome] = useState<RuntimeCallRecord["outcome"]>("interested");
  const [lastTestCall, setLastTestCall] = useState<RuntimeCallRecord | null>(null);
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

  async function handleRunTestCall() {
    try {
      const created = await runTestConsoleCall({
        projectId: "project_alpha",
        leadId: "lead_test_console",
        targetNumber: testTargetNumber,
        agentName,
        instructions,
        runtimeConfig: {
          provider: "openai",
          model,
          voice,
          transport,
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        desiredOutcome: testOutcome
      });
      setLastTestCall(created);
      setNotice(`Dry-run call stored with outcome ${created.outcome}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not run test call.");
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
              session plan for the current control-plane state.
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
              No blueprint yet. Build one after loading provider, secret, and workflow data from
              Settings.
            </p>
          )}
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Agent Test Console</h2>
              <p>Run a live-safe dry-run call through the current provider, secret, workflow, and runtime configuration.</p>
            </div>
            <span className="badge">Dry Run</span>
          </div>
          <div className="field-grid">
            <label>
              <span>Target Number</span>
              <input
                aria-label="Target Number"
                value={testTargetNumber}
                onChange={(event) => setTestTargetNumber(event.target.value)}
              />
            </label>
            <label>
              <span>Expected Outcome</span>
              <select
                aria-label="Expected Outcome"
                value={testOutcome}
                onChange={(event) => setTestOutcome(event.target.value as RuntimeCallRecord["outcome"])}
              >
                <option value="interested">interested</option>
                <option value="no_answer">no_answer</option>
                <option value="dnc">dnc</option>
                <option value="callback_requested">callback_requested</option>
                <option value="error">error</option>
              </select>
            </label>
          </div>
          <div className="action-row">
            <button className="button primary" type="button" onClick={() => void handleRunTestCall()}>
              Run Dry-Run Call
            </button>
          </div>
          {lastTestCall ? (
            <div className="stack-list">
              <div className="stack-item">
                <strong>Last Dry Run</strong>
                <span>{lastTestCall.targetNumber}</span>
                <span>{lastTestCall.outcome}</span>
              </div>
              <div className="stack-item">
                <strong>Stored Events</strong>
                <span>{lastTestCall.events.map((item) => item.eventType).join(", ")}</span>
              </div>
            </div>
          ) : (
            <p className="empty-state">No dry-run call yet. Run the test console after loading a valid control-plane configuration.</p>
          )}
        </article>
      </section>
    </>
  );
}
