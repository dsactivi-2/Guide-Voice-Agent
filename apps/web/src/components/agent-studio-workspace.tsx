"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildLocalBlueprint,
  type AgentBlueprint,
  type LiveRuntimeSnapshot,
  loadRuntimeSettings,
  type ProviderRecord,
  type SecretRecord,
  type TelnyxRuntimeValidationRecord,
  type WorkflowRecord
} from "./control-plane-demo";
import {
  buildSessionBlueprintViaRuntime,
  loadControlPlaneData,
  loadLiveRuntimeAudit,
  loadLiveRuntimeSnapshot,
  validateOpenAiRuntimeViaGateway,
  validateTelnyxRuntimeViaGateway
} from "./control-plane-service";
import {
  startLiveCall,
  runTestConsoleCall,
  type RuntimeCallRecord
} from "./voice-runtime-service";

export function AgentStudioWorkspace() {
  const defaultProjectId = "";
  const defaultTestTargetNumber = "+491701234567";
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [secrets, setSecrets] = useState<SecretRecord[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [projectId, setProjectId] = useState(defaultProjectId);
  const hasManualProjectIdRef = useRef(false);
  const [agentName, setAgentName] = useState("Closer DE");
  const hasManualAgentNameRef = useRef(false);
  const [instructions, setInstructions] = useState(
    "You are a German outbound closer. Keep answers short and always push to the next sales step."
  );
  const hasManualInstructionsRef = useRef(false);
  const [model, setModel] = useState("gpt-realtime");
  const hasManualModelRef = useRef(false);
  const [voice, setVoice] = useState("alloy");
  const hasManualVoiceRef = useRef(false);
  const [transport, setTransport] = useState<"sip" | "websocket">("sip");
  const [blueprint, setBlueprint] = useState<AgentBlueprint | null>(null);
  const [testTargetNumber, setTestTargetNumber] = useState(defaultTestTargetNumber);
  const hasManualTestTargetNumberRef = useRef(false);
  const [testOutcome, setTestOutcome] = useState<RuntimeCallRecord["outcome"]>("interested");
  const [lastTestCall, setLastTestCall] = useState<RuntimeCallRecord | null>(null);
  const [lastLiveCall, setLastLiveCall] = useState<{
    jobId: string;
    callId: string;
    sessionRecordId: string;
    targetNumber: string;
  } | null>(null);
  const [liveRuntime, setLiveRuntime] = useState<LiveRuntimeSnapshot>({
    mode: "fallback",
    providers: []
  });
  const [telnyxValidation, setTelnyxValidation] = useState<
    | TelnyxRuntimeValidationRecord
    | {
        status: "idle";
        message: string;
        checkedAt?: string;
        matchedConnection?: boolean;
        matchedOutboundVoiceProfile?: boolean;
        matchedCallerNumber?: boolean;
        callerNumberSource?: "phone_numbers" | "verified_numbers" | null;
        resourceCounts?: {
          phoneNumbers: number;
          verifiedNumbers: number;
        };
      }
  >({
    status: "idle",
    message: "Run the Telnyx validation to verify the real carrier runtime."
  });
  const [openAiValidation, setOpenAiValidation] = useState<{
    status: "idle" | "ready" | "missing_api_key" | "invalid_credentials" | "provider_error";
    message: string;
    checkedAt?: string;
    sessionType?: string;
    clientSecretExpiresAt?: number;
  }>({
    status: "idle",
    message: "Run the OpenAI validation to verify the realtime runtime."
  });
  const [liveAudit, setLiveAudit] = useState<{
    overall: "idle" | "PASS" | "WARN" | "FAIL" | "PASS_WITH_GAPS";
    finishedAt?: string;
    checks: Array<{
      id: string;
      level: "PASS" | "WARN" | "FAIL" | "PASS_WITH_GAPS";
      message: string;
    }>;
  }>({
    overall: "idle",
    checks: []
  });
  const [notice, setNotice] = useState(
    "Load provider, secret, and workflow data from Settings before building the session blueprint."
  );

  async function refreshControlPlane() {
    const [data, runtime] = await Promise.all([loadControlPlaneData(), loadLiveRuntimeSnapshot()]);
    const persistedRuntimeSettings = loadRuntimeSettings();
    const runtimeOpenAi = runtime.providers.find((item) => item.provider === "openai");
    const effectiveProjectId =
      data.runtimeSettings.defaultProjectId ||
      persistedRuntimeSettings.defaultProjectId ||
      runtimeOpenAi?.runtimeConfig?.projectId ||
      "";
    const effectiveAgentName =
      data.runtimeSettings.voiceAgentName ||
      persistedRuntimeSettings.voiceAgentName ||
      runtimeOpenAi?.runtimeConfig?.agentName ||
      "";
    const effectiveModel =
      data.runtimeSettings.voiceRuntimeModel ||
      persistedRuntimeSettings.voiceRuntimeModel ||
      runtimeOpenAi?.runtimeConfig?.model ||
      "";
    const effectiveVoice =
      data.runtimeSettings.voiceRuntimeVoice ||
      persistedRuntimeSettings.voiceRuntimeVoice ||
      runtimeOpenAi?.runtimeConfig?.voice ||
      "";
    setProviders(data.providers);
    setSecrets(data.secrets);
    setWorkflows(data.workflows);
    if (effectiveProjectId && !hasManualProjectIdRef.current) {
      setProjectId(effectiveProjectId);
    }
    if (effectiveAgentName && !hasManualAgentNameRef.current) {
      setAgentName(effectiveAgentName);
    }
    if (data.runtimeSettings.voiceAgentInstructions && !hasManualInstructionsRef.current) {
      setInstructions(data.runtimeSettings.voiceAgentInstructions);
    }
    if (effectiveModel && !hasManualModelRef.current) {
      setModel(effectiveModel);
    }
    if (effectiveVoice && !hasManualVoiceRef.current) {
      setVoice(effectiveVoice);
    }
    setLiveRuntime(runtime);
    const runtimeTelnyx = runtime.providers.find((item) => item.provider === "telnyx");
    if (runtimeTelnyx?.testTargetNumber1 && !hasManualTestTargetNumberRef.current) {
      setTestTargetNumber(runtimeTelnyx.testTargetNumber1);
    }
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
  const telnyxRuntime = useMemo(
    () => liveRuntime.providers.find((item) => item.provider === "telnyx"),
    [liveRuntime]
  );
  const openAiRuntime = useMemo(
    () => liveRuntime.providers.find((item) => item.provider === "openai"),
    [liveRuntime]
  );

  async function handleBuildBlueprint() {
    try {
      let next: AgentBlueprint;
      try {
        next = await buildSessionBlueprintViaRuntime({
          projectId: projectId.trim(),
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
          providers,
          secrets,
          workflows
        });
      } catch {
        next = buildLocalBlueprint({
          agentName,
          model,
          voice,
          transport,
          providers,
          secrets,
          workflows
        });
      }
      setBlueprint(next);
      setNotice("Session blueprint ready.");
    } catch (error) {
      setBlueprint(null);
      setNotice(error instanceof Error ? error.message : "Could not build blueprint.");
    }
  }

  async function handleRunTestCall() {
    if (!projectId.trim()) {
      setNotice("Project ID is required. Save Runtime / Public Routing settings or enter it here.");
      return;
    }

    try {
      const created = await runTestConsoleCall({
        projectId: projectId.trim(),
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

  async function handleStartLiveCall() {
    if (!projectId.trim()) {
      setNotice("Project ID is required. Save Runtime / Public Routing settings or enter it here.");
      return;
    }

    try {
      const started = await startLiveCall({
        projectId: projectId.trim(),
        leadId: "lead_live_console",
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
        }
      });
      setLastLiveCall({
        jobId: started.job.jobId,
        callId: started.call.id,
        sessionRecordId: started.session.id,
        targetNumber: started.call.targetNumber
      });
      setNotice(`Live call queued for ${started.call.targetNumber}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not start live call.");
    }
  }

  async function handleValidateTelnyxRuntime() {
    try {
      const result = await validateTelnyxRuntimeViaGateway();
      setTelnyxValidation(result);
      setNotice(result.message);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not validate Telnyx runtime.";
      setTelnyxValidation({
        provider: "telnyx",
        status: "provider_error",
        message,
        checkedAt: new Date().toISOString(),
        matchedConnection: false,
        matchedOutboundVoiceProfile: false,
        matchedCallerNumber: false,
        callerNumberSource: null,
        resourceCounts: {
          phoneNumbers: 0,
          verifiedNumbers: 0
        }
      });
      setNotice(message);
    }
  }

  async function handleValidateOpenAiRuntime() {
    if (!projectId.trim()) {
      setNotice("Project ID is required. Save Runtime / Public Routing settings or enter it here.");
      return;
    }

    try {
      const result = await validateOpenAiRuntimeViaGateway({
        projectId: projectId.trim(),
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
        providers,
        secrets,
        workflows
      });
      setOpenAiValidation(result);
      setNotice(result.message);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not validate OpenAI runtime.";
      setOpenAiValidation({
        status: "provider_error",
        message
      });
      setNotice(message);
    }
  }

  async function handleRunLiveAudit() {
    try {
      const result = await loadLiveRuntimeAudit();
      setLiveAudit({
        overall: result.overall,
        finishedAt: result.finishedAt,
        checks: result.checks.map((item) => ({
          id: item.id,
          level: item.level,
          message: item.message
        }))
      });
      setNotice(`Live runtime audit finished with ${result.overall}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not run live runtime audit.";
      setLiveAudit({
        overall: "FAIL",
        checks: [
          {
            id: "audit.request",
            level: "FAIL",
            message
          }
        ]
      });
      setNotice(message);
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
              <span>Project ID</span>
              <input
                aria-label="Project ID"
                value={projectId}
                onChange={(event) => {
                  hasManualProjectIdRef.current = true;
                  setProjectId(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Agent Name</span>
              <input
                aria-label="Agent Name"
                value={agentName}
                onChange={(event) => {
                  hasManualAgentNameRef.current = true;
                  setAgentName(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Model</span>
              <input
                aria-label="Model"
                value={model}
                onChange={(event) => {
                  hasManualModelRef.current = true;
                  setModel(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Voice</span>
              <select
                aria-label="Voice"
                value={voice}
                onChange={(event) => {
                  hasManualVoiceRef.current = true;
                  setVoice(event.target.value);
                }}
              >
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
                onChange={(event) => {
                  hasManualInstructionsRef.current = true;
                  setInstructions(event.target.value);
                }}
                rows={6}
              />
            </label>
          </div>
          <div className="action-row">
            <button className="button primary" type="button" onClick={() => void handleBuildBlueprint()}>
              Build Session Blueprint
            </button>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Live Runtime Readiness</h2>
              <p>Shows whether the env-backed Voice Gateway has enough Telnyx runtime config for real outbound sessions.</p>
            </div>
            <span className={telnyxRuntime?.liveRuntimeReady ? "badge success" : "badge muted"}>
              {telnyxRuntime?.liveRuntimeReady ? "ready" : liveRuntime.mode === "api" ? "blocked" : "unavailable"}
            </span>
          </div>
          {telnyxRuntime ? (
            <div className="stack-list">
              <div className="stack-item">
                <strong>Runtime Source</strong>
                <span>{liveRuntime.mode === "api" ? "voice-gateway env" : "runtime unavailable"}</span>
              </div>
              <div className="stack-item">
                <strong>Required Runtime Fields</strong>
                <span>
                  {telnyxRuntime.missingRuntimeFields && telnyxRuntime.missingRuntimeFields.length > 0
                    ? telnyxRuntime.missingRuntimeFields.join(", ")
                    : "all runtime fields present"}
                </span>
              </div>
              <div className="stack-item">
                <strong>Resolved Connection</strong>
                <span>{telnyxRuntime.runtimeConfig?.connectionId ?? "missing"}</span>
              </div>
              <div className="stack-item">
                <strong>Resolved Voice Profile</strong>
                <span>{telnyxRuntime.runtimeConfig?.outboundVoiceProfileId ?? "missing"}</span>
              </div>
              <div className="stack-item">
                <strong>Resolved Caller Number</strong>
                <span>{telnyxRuntime.runtimeConfig?.defaultFromNumber ?? "missing"}</span>
              </div>
              <div className="stack-item">
                <strong>Test Target</strong>
                <span>{telnyxRuntime.testTargetNumber1 ?? "missing"}</span>
              </div>
              <div className="stack-item">
                <strong>Carrier Validation</strong>
                <span>{telnyxValidation.status}</span>
              </div>
              <div className="stack-item">
                <strong>Validation Message</strong>
                <span>{telnyxValidation.message}</span>
              </div>
              {telnyxValidation.checkedAt ? (
                <div className="stack-item">
                  <strong>Checked At</strong>
                  <span>{telnyxValidation.checkedAt}</span>
                </div>
              ) : null}
              {typeof telnyxValidation.matchedConnection === "boolean" ? (
                <div className="stack-item">
                  <strong>Matched Connection</strong>
                  <span>{telnyxValidation.matchedConnection ? "yes" : "no"}</span>
                </div>
              ) : null}
              {typeof telnyxValidation.matchedOutboundVoiceProfile === "boolean" ? (
                <div className="stack-item">
                  <strong>Matched Voice Profile</strong>
                  <span>{telnyxValidation.matchedOutboundVoiceProfile ? "yes" : "no"}</span>
                </div>
              ) : null}
              {typeof telnyxValidation.matchedCallerNumber === "boolean" ? (
                <div className="stack-item">
                  <strong>Matched Caller Number</strong>
                  <span>
                    {telnyxValidation.matchedCallerNumber
                      ? `yes${telnyxValidation.callerNumberSource ? ` via ${telnyxValidation.callerNumberSource}` : ""}`
                      : "no"}
                  </span>
                </div>
              ) : null}
              {telnyxValidation.resourceCounts ? (
                <div className="stack-item">
                  <strong>Number Inventory</strong>
                  <span>
                    {telnyxValidation.resourceCounts.phoneNumbers} phone numbers / {telnyxValidation.resourceCounts.verifiedNumbers} verified numbers
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="empty-state">Voice Gateway runtime snapshot unavailable.</p>
          )}
          {openAiRuntime?.runtimeConfig ? (
            <div className="stack-list" style={{ marginTop: 16 }}>
              <div className="stack-item">
                <strong>OpenAI Runtime</strong>
                <span>
                  {(openAiRuntime.runtimeConfig.model ?? "gpt-realtime")} /{" "}
                  {(openAiRuntime.runtimeConfig.voice ?? "alloy")} /{" "}
                  {(openAiRuntime.runtimeConfig.language ?? "de")}
                </span>
              </div>
              <div className="stack-item">
                <strong>Resolved Agent Name</strong>
                <span>{openAiRuntime.runtimeConfig.agentName ?? "Closer DE"}</span>
              </div>
              <div className="stack-item">
                <strong>Instructions Source</strong>
                <span>
                  {openAiRuntime.runtimeConfig.hasExplicitInstructions
                    ? "explicit runtime instructions"
                    : "default instructions fallback"}
                </span>
              </div>
              <div className="stack-item">
                <strong>Initial Response Source</strong>
                <span>
                  {openAiRuntime.runtimeConfig.hasExplicitInitialResponse
                    ? "explicit sideband response"
                    : "default sideband response fallback"}
                </span>
              </div>
            </div>
          ) : null}
          <div className="action-row">
            <button className="button secondary" type="button" onClick={() => void handleValidateTelnyxRuntime()}>
              Validate Telnyx Runtime
            </button>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>OpenAI Runtime Validation</h2>
              <p>Requests a short-lived Realtime client secret to verify that the current model, voice, and API key are valid.</p>
            </div>
            <span className={openAiValidation.status === "ready" ? "badge success" : "badge muted"}>
              {openAiValidation.status}
            </span>
          </div>
          <div className="stack-list">
            <div className="stack-item">
              <strong>Validation Message</strong>
              <span>{openAiValidation.message}</span>
            </div>
            {openAiValidation.checkedAt ? (
              <div className="stack-item">
                <strong>Checked At</strong>
                <span>{openAiValidation.checkedAt}</span>
              </div>
            ) : null}
            {openAiValidation.sessionType ? (
              <div className="stack-item">
                <strong>Session Type</strong>
                <span>{openAiValidation.sessionType}</span>
              </div>
            ) : null}
            <div className="stack-item">
              <strong>Webhook Endpoint</strong>
              <span>{openAiRuntime?.webhookEndpointUrl ?? "unresolved"}</span>
            </div>
            {openAiValidation.clientSecretExpiresAt ? (
              <div className="stack-item">
                <strong>Client Secret Expires At</strong>
                <span>{openAiValidation.clientSecretExpiresAt}</span>
              </div>
            ) : null}
          </div>
          <div className="action-row">
            <button className="button secondary" type="button" onClick={() => void handleValidateOpenAiRuntime()}>
              Validate OpenAI Runtime
            </button>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Live Runtime Audit</h2>
              <p>Runs the combined Phase-1 runtime audit against the current Voice Gateway env and provider state.</p>
            </div>
            <span className={liveAudit.overall === "PASS" ? "badge success" : "badge muted"}>
              {liveAudit.overall}
            </span>
          </div>
          {liveAudit.checks.length > 0 ? (
            <div className="stack-list">
              {liveAudit.checks.map((item) => (
                <div key={item.id} className="stack-item">
                  <strong>{item.id}</strong>
                  <span>{item.level}</span>
                  <span>{item.message}</span>
                </div>
              ))}
              {liveAudit.finishedAt ? (
                <div className="stack-item">
                  <strong>Finished At</strong>
                  <span>{liveAudit.finishedAt}</span>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="empty-state">No combined runtime audit yet. Run it after loading the current control-plane state.</p>
          )}
          <div className="action-row">
            <button className="button secondary" type="button" onClick={() => void handleRunLiveAudit()}>
              Run Live Runtime Audit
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
                onChange={(event) => {
                  hasManualTestTargetNumberRef.current = true;
                  setTestTargetNumber(event.target.value);
                }}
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
            <button className="button secondary" type="button" onClick={() => void handleStartLiveCall()}>
              Start Live Call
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
          {lastLiveCall ? (
            <div className="stack-list">
              <div className="stack-item">
                <strong>Last Live Start</strong>
                <span>{lastLiveCall.targetNumber}</span>
                <span>{lastLiveCall.callId}</span>
              </div>
              <div className="stack-item">
                <strong>Queue / Session</strong>
                <span>{lastLiveCall.jobId}</span>
                <span>{lastLiveCall.sessionRecordId}</span>
              </div>
            </div>
          ) : null}
        </article>
      </section>
    </>
  );
}
