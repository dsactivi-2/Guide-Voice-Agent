"use client";

import { useEffect, useRef, useState } from "react";
import {
  resetControlPlaneDemo,
  type ProviderRecord,
  type RuntimeSecretRecord,
  type RuntimeSettingsRecord,
  type SecretRecord,
  type TelnyxProviderDiscoveryRecord,
  type WebhookRecord,
  type WorkflowRecord
} from "./control-plane-demo";
import {
  bootstrapTelnyxProviderViaControlPlane,
  discoverTelnyxProviderViaControlPlane,
  exportRuntimeProfile,
  loadControlPlaneData,
  loadPublicRoutingAudit,
  loadLiveRuntimeAudit,
  loadPublicRoutingManifest,
  loadRuntimeProfileLint,
  loadLiveRuntimeSnapshot,
  resetControlPlaneData,
  saveProviderViaControlPlane,
  saveRuntimeSettingsViaControlPlane,
  saveSecretViaControlPlane,
  saveWebhookViaControlPlane,
  saveWorkflowViaControlPlane,
  syncRuntimeProfile,
  type RuntimeProfileExportRecord,
  type RuntimeProfileSyncRecord
} from "./control-plane-service";
import type { PublicRoutingManifestRecord } from "./control-plane-demo";
import type { PublicRoutingAuditRecord } from "./control-plane-demo";

const initialProvider: ProviderRecord = {
  provider: "telnyx",
  connectionId: "",
  outboundVoiceProfileId: "",
  defaultFromNumber: "+491234567890",
  dailySpendLimit: 500,
  concurrentCallLimit: 20
};

const initialWorkflow: WorkflowRecord = {
  id: "",
  name: "",
  scope: "project",
  status: "active",
  triggerEvent: "call.no_answer",
  delayMinutes: 15
};

const initialWebhook: WebhookRecord = {
  id: "",
  name: "",
  url: "https://example.com/hooks/outcomes",
  status: "active",
  authType: "bearer"
};

const initialRuntimeSettings: RuntimeSettingsRecord = {
  defaultProjectId: "",
  openAiProjectId: "",
  apiPublicBaseUrl: "",
  voiceGatewayPublicBaseUrl: "",
  testTargetNumber1: "",
  testTargetNumber2: "",
  voiceRuntimeModel: "",
  voiceRuntimeVoice: "",
  voiceRuntimeLanguage: "",
  voiceAgentName: "",
  voiceAgentInstructions: "",
  voiceInitialResponse: ""
};

export function SettingsWorkspace() {
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [secrets, setSecrets] = useState<SecretRecord[]>([]);
  const [secretRuntimeState, setSecretRuntimeState] = useState<RuntimeSecretRecord[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [liveRuntime, setLiveRuntime] = useState<{
    mode: "api" | "fallback";
    publicRouting?: {
      telnyxEventsWebhookUrl?: string | null;
      openAiWebhookEventUrl?: string | null;
      openAiSipUri?: string | null;
    };
    runtimeSecrets?: RuntimeSecretRecord[];
    providers: Array<{
      provider: "telnyx" | "openai";
      configured: boolean;
      requiredSecrets: string[];
      webhookEndpointUrl?: string | null;
      liveRuntimeReady?: boolean;
      missingRuntimeFields?: string[];
      runtimeConfig?: {
        connectionId?: string;
        outboundVoiceProfileId?: string;
        defaultFromNumber?: string;
        dailySpendLimit?: number;
        concurrentCallLimit?: number;
        projectId?: string | null;
        model?: string;
        voice?: string;
        language?: string;
        agentName?: string;
        hasExplicitInstructions?: boolean;
        hasExplicitInitialResponse?: boolean;
      } | null;
      testTargetNumber1?: string | null;
      testTargetNumber2?: string | null;
    }>;
  }>({
    mode: "fallback",
    providers: []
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
  const [routingManifest, setRoutingManifest] = useState<
    PublicRoutingManifestRecord | {
      overall: "partial";
      openAi: {
        projectId: null;
        sipUri: null;
        webhookEventUrl: null;
        webhookSecretConfigured: false;
      };
      telnyx: {
        eventsWebhookUrl: null;
        connectionId: null;
        outboundVoiceProfileId: null;
        defaultCallerNumber: null;
      };
      missing: string[];
    }
  >({
    overall: "partial",
    openAi: {
      projectId: null,
      sipUri: null,
      webhookEventUrl: null,
      webhookSecretConfigured: false
    },
    telnyx: {
      eventsWebhookUrl: null,
      connectionId: null,
      outboundVoiceProfileId: null,
      defaultCallerNumber: null
    },
    missing: []
  });
  const [publicRoutingAudit, setPublicRoutingAudit] = useState<
    PublicRoutingAuditRecord | {
      overall: "idle";
      checks: Array<{
        id: string;
        level: "PASS" | "WARN" | "FAIL";
        message: string;
      }>;
      startedAt?: string;
      finishedAt?: string;
    }
  >({
    overall: "idle",
    checks: []
  });
  const [runtimeProfileName, setRuntimeProfileName] = useState("voice-sales-os");
  const [runtimeProfileLint, setRuntimeProfileLint] = useState<{
    profile: string;
    overall: "idle" | "PASS" | "WARN" | "FAIL";
    sharedEnvFile?: string;
    profileEnvFile?: string;
    checks: Array<{
      id: string;
      level: "PASS" | "WARN" | "FAIL";
      message: string;
    }>;
  }>({
    profile: "voice-sales-os",
    overall: "idle",
    checks: []
  });
  const [runtimeProfileSync, setRuntimeProfileSync] = useState<
    | RuntimeProfileSyncRecord
    | {
        profile: string;
        status: "idle";
        message: string;
        sharedEnvFile?: string;
        profileEnvFile?: string;
        syncedSecrets: string[];
        missingRuntimeFields: string[];
      }
  >({
    profile: "voice-sales-os",
    status: "idle",
    message: "Sync the selected runtime profile into the control-plane store.",
    syncedSecrets: [],
    missingRuntimeFields: []
  });
  const [runtimeProfileExport, setRuntimeProfileExport] = useState<
    | RuntimeProfileExportRecord
    | {
        profile: string;
        status: "idle";
        message: string;
        sharedEnvFile?: string;
        profileEnvFile?: string;
        exportedSecrets: string[];
        skippedSecrets: string[];
        exportedRuntimeFields: string[];
        missingRuntimeFields: string[];
        createdProfileEnvFile: boolean;
      }
  >({
    profile: "voice-sales-os",
    status: "idle",
    message: "Export the current control-plane configuration back into the selected runtime profile.",
    exportedSecrets: [],
    skippedSecrets: [],
    exportedRuntimeFields: [],
    missingRuntimeFields: [],
    createdProfileEnvFile: false
  });
  const [providerForm, setProviderForm] = useState(initialProvider);
  const [runtimeSettingsForm, setRuntimeSettingsForm] = useState(initialRuntimeSettings);
  const runtimeSettingsFormRef = useRef(initialRuntimeSettings);
  const runtimeSettingsElementRef = useRef<HTMLFormElement | null>(null);
  const hasManualRuntimeSettingsRef = useRef(false);
  const [secretName, setSecretName] = useState<SecretRecord["name"]>("OPENAI_API_KEY");
  const [secretValue, setSecretValue] = useState("");
  const [workflowForm, setWorkflowForm] = useState(initialWorkflow);
  const [webhookForm, setWebhookForm] = useState(initialWebhook);
  const [telnyxDiscovery, setTelnyxDiscovery] = useState<
    | TelnyxProviderDiscoveryRecord
    | {
        status: "idle";
        message: string;
        checkedAt?: string;
        resourceCounts?: {
          credentialConnections: number;
          outboundVoiceProfiles: number;
          phoneNumbers: number;
          verifiedNumbers: number;
        };
      }
  >({
    status: "idle",
    message: "Discover Telnyx resources to auto-fill the live provider config."
  });
  const [notice, setNotice] = useState("Loading control plane data.");

  useEffect(() => {
    void refreshControlPlane();
  }, []);

  function replaceRuntimeSettingsForm(next: RuntimeSettingsRecord, options?: { markClean?: boolean }) {
    runtimeSettingsFormRef.current = next;
    if (options?.markClean) {
      hasManualRuntimeSettingsRef.current = false;
    }
    setRuntimeSettingsForm(next);
  }

  function updateRuntimeSettingsForm(patch: Partial<RuntimeSettingsRecord>) {
    hasManualRuntimeSettingsRef.current = true;
    setRuntimeSettingsForm((current) => {
      const next = {
        ...current,
        ...patch
      };
      runtimeSettingsFormRef.current = next;
      return next;
    });
  }

  function readRuntimeSettingsFormValues() {
    const form = runtimeSettingsElementRef.current;

    if (!form) {
      return runtimeSettingsFormRef.current;
    }

    const data = new FormData(form);
    return {
      defaultProjectId: String(data.get("defaultProjectId") ?? ""),
      openAiProjectId: String(data.get("openAiProjectId") ?? ""),
      apiPublicBaseUrl: String(data.get("apiPublicBaseUrl") ?? ""),
      voiceGatewayPublicBaseUrl: String(data.get("voiceGatewayPublicBaseUrl") ?? ""),
      testTargetNumber1: String(data.get("testTargetNumber1") ?? ""),
      testTargetNumber2: String(data.get("testTargetNumber2") ?? ""),
      voiceRuntimeModel: String(data.get("voiceRuntimeModel") ?? ""),
      voiceRuntimeVoice: String(data.get("voiceRuntimeVoice") ?? ""),
      voiceRuntimeLanguage: String(data.get("voiceRuntimeLanguage") ?? ""),
      voiceAgentName: String(data.get("voiceAgentName") ?? ""),
      voiceAgentInstructions: String(data.get("voiceAgentInstructions") ?? ""),
      voiceInitialResponse: String(data.get("voiceInitialResponse") ?? "")
    } satisfies RuntimeSettingsRecord;
  }

  async function refreshControlPlane(
    nextNotice?: string,
    options?: {
      forceRuntimeSettings?: boolean;
    }
  ) {
    const [data, runtime, manifest] = await Promise.all([
      loadControlPlaneData(),
      loadLiveRuntimeSnapshot(),
      loadPublicRoutingManifest()
    ]);
    setProviders(data.providers);
    if (options?.forceRuntimeSettings || !hasManualRuntimeSettingsRef.current) {
      replaceRuntimeSettingsForm(data.runtimeSettings, {
        markClean: options?.forceRuntimeSettings
      });
    }
    setSecrets(data.secrets);
    setSecretRuntimeState(
      data.secretRuntimeState ?? (runtime.mode === "fallback" ? [] : runtime.runtimeSecrets ?? [])
    );
    setWorkflows(data.workflows);
    setWebhooks(data.webhooks);
    setLiveRuntime(runtime);
    setRoutingManifest(manifest);
    setNotice(
      nextNotice ??
        (data.mode === "api"
          ? "Connected to the API control plane."
          : "API unavailable. Using local fallback storage.")
    );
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

  async function handleRunPublicRoutingAudit() {
    try {
      const result = await loadPublicRoutingAudit();
      setPublicRoutingAudit(result);
      setNotice(`Public reachability audit finished with ${result.overall}.`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not run public reachability audit.";
      const failedAt = new Date().toISOString();
      setPublicRoutingAudit({
        startedAt: failedAt,
        finishedAt: failedAt,
        overall: "FAIL",
        checks: [
          {
            id: "routing.audit.request",
            level: "FAIL",
            message
          }
        ]
      });
      setNotice(message);
    }
  }

  async function handleRunRuntimeProfileLint() {
    try {
      const result = await loadRuntimeProfileLint(runtimeProfileName);
      setRuntimeProfileLint({
        profile: result.profile,
        overall: result.overall,
        sharedEnvFile: result.sharedEnvFile,
        profileEnvFile: result.profileEnvFile,
        checks: result.checks
      });
      setNotice(`Runtime profile lint finished with ${result.overall} for ${result.profile}.`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not run runtime profile lint.";
      setRuntimeProfileLint({
        profile: runtimeProfileName,
        overall: "FAIL",
        checks: [
          {
            id: "runtime-profile.request",
            level: "FAIL",
            message
          }
        ]
      });
      setNotice(message);
    }
  }

  async function handleSyncRuntimeProfile() {
    try {
      const result = await syncRuntimeProfile(runtimeProfileName);
      setRuntimeProfileSync(result);
      if (result.providerConfig) {
        setProviderForm(result.providerConfig);
      }
      if (result.runtimeSettings) {
        replaceRuntimeSettingsForm(result.runtimeSettings, {
          markClean: true
        });
      }
      await refreshControlPlane(result.message, {
        forceRuntimeSettings: true
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not sync the runtime profile.";
      setRuntimeProfileSync({
        profile: runtimeProfileName,
        status: "idle",
        message,
        syncedSecrets: [],
        missingRuntimeFields: []
      });
      setNotice(message);
    }
  }

  async function handleExportRuntimeProfile() {
    try {
      const result = await exportRuntimeProfile(runtimeProfileName);
      setRuntimeProfileExport(result);
      setNotice(result.message);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not export the runtime profile.";
      setRuntimeProfileExport({
        profile: runtimeProfileName,
        status: "idle",
        message,
        exportedSecrets: [],
        skippedSecrets: [],
        exportedRuntimeFields: [],
        missingRuntimeFields: [],
        createdProfileEnvFile: false
      });
      setNotice(message);
    }
  }

  async function handleProviderSave() {
    const result = await saveProviderViaControlPlane(providerForm);
    await refreshControlPlane(
      result.mode === "api"
        ? `Saved provider ${providerForm.connectionId} via API.`
        : `Saved provider ${providerForm.connectionId} in local fallback mode.`
    );
  }

  async function handleRuntimeSettingsSave() {
    const nextRuntimeSettings = readRuntimeSettingsFormValues();
    replaceRuntimeSettingsForm(nextRuntimeSettings);
    const result = await saveRuntimeSettingsViaControlPlane(nextRuntimeSettings);
    replaceRuntimeSettingsForm(result.item, {
      markClean: true
    });
    await refreshControlPlane(
      result.mode === "api"
        ? "Saved runtime settings via API."
        : "Saved runtime settings in local fallback mode.",
      {
        forceRuntimeSettings: true
      }
    );
  }

  async function handleTelnyxDiscovery() {
    try {
      const result = await discoverTelnyxProviderViaControlPlane();
      setTelnyxDiscovery(result);
      if (result.providerConfig) {
        setProviderForm(result.providerConfig);
      }
      await refreshControlPlane(result.message);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not discover Telnyx resources.";
      setTelnyxDiscovery({
        status: "provider_error",
        message,
        checkedAt: new Date().toISOString(),
        resourceCounts: {
          credentialConnections: 0,
          outboundVoiceProfiles: 0,
          phoneNumbers: 0,
          verifiedNumbers: 0
        }
      });
      setNotice(message);
    }
  }

  async function handleTelnyxBootstrap() {
    try {
      const result = await bootstrapTelnyxProviderViaControlPlane();
      setTelnyxDiscovery(result);
      if (result.providerConfig) {
        setProviderForm(result.providerConfig);
      }
      await refreshControlPlane(result.message);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not bootstrap Telnyx resources.";
      setTelnyxDiscovery({
        status: "provider_error",
        message,
        checkedAt: new Date().toISOString(),
        resourceCounts: {
          credentialConnections: 0,
          outboundVoiceProfiles: 0,
          phoneNumbers: 0,
          verifiedNumbers: 0
        }
      });
      setNotice(message);
    }
  }

  async function handleSecretSave() {
    if (!secretValue.trim()) {
      setNotice("Enter a secret value before saving.");
      return;
    }

    const result = await saveSecretViaControlPlane({
      name: secretName,
      scope: "platform",
      value: secretValue
    });
    setSecrets(result.items);
    setSecretRuntimeState(result.secretRuntimeState);
    setSecretValue("");
    await refreshControlPlane(
      result.mode === "api"
        ? `Saved secret ${secretName} via API.`
        : `Saved secret ${secretName} in local fallback mode.`
    );
  }

  async function handleWorkflowSave() {
    if (!workflowForm.id.trim() || !workflowForm.name.trim()) {
      setNotice("Workflow ID and name are required.");
      return;
    }

    const nextWorkflow = workflowForm;
    const result = await saveWorkflowViaControlPlane(nextWorkflow);
    setWorkflowForm(initialWorkflow);
    await refreshControlPlane(
      result.mode === "api"
        ? `Saved workflow ${nextWorkflow.id} via API.`
        : `Saved workflow ${nextWorkflow.id} in local fallback mode.`
    );
  }

  async function handleWebhookSave() {
    if (!webhookForm.id.trim() || !webhookForm.name.trim() || !webhookForm.url.trim()) {
      setNotice("Webhook ID, name, and URL are required.");
      return;
    }

    const nextWebhook = webhookForm;
    const result = await saveWebhookViaControlPlane(nextWebhook);
    setWebhookForm(initialWebhook);
    await refreshControlPlane(
      result.mode === "api"
        ? `Saved webhook ${nextWebhook.id} via API.`
        : `Saved webhook ${nextWebhook.id} in local fallback mode.`
    );
  }

  async function handleReset() {
    const result = await resetControlPlaneData();
    if (result.mode === "fallback") {
      resetControlPlaneDemo();
    }

    await refreshControlPlane(
      result.mode === "api" ? "Reset control plane data via API." : "Reset local fallback data.",
      {
        forceRuntimeSettings: true
      }
    );
    setProviderForm(initialProvider);
    replaceRuntimeSettingsForm(initialRuntimeSettings, {
      markClean: true
    });
    setWorkflowForm(initialWorkflow);
    setWebhookForm(initialWebhook);
    setSecretName("OPENAI_API_KEY");
    setSecretValue("");
  }

  function getSecretBadgeClass(status: SecretRecord["status"]) {
    if (status === "valid") {
      return "badge success";
    }

    if (status === "invalid" || status === "expiring") {
      return "badge";
    }

    return "badge muted";
  }

  return (
    <>
      <section className="hero">
        <div className="hero-actions">
          <div>
            <h1>Settings</h1>
            <p className="list-copy">
              Configure the live control plane for the outbound voice core. This MVP stores data
              through the API when available and falls back locally only when the API is offline.
            </p>
          </div>
          <div className="action-row">
            <a className="button secondary" href="#providers">
              Providers
            </a>
            <a className="button secondary" href="#workflows">
              Workflows
            </a>
            <button className="button ghost" type="button" onClick={handleReset}>
              Reset Control Plane Data
            </button>
            <button className="button ghost" type="button" onClick={() => void refreshControlPlane()}>
              Reload Data
            </button>
          </div>
        </div>
        <div className="status-banner" role="status">
          {notice}
        </div>
      </section>

      <section className="grid control-grid">
        <article className="card" id="providers">
          <div className="card-header">
            <div>
              <h2>Telephony / Providers</h2>
              <p>Save the current Telnyx connection that later feeds the session blueprint.</p>
            </div>
            <span className="badge">Telnyx</span>
          </div>
          <div className="field-grid">
            <label>
              <span>Connection ID</span>
              <input
                aria-label="Connection ID"
                value={providerForm.connectionId}
                onChange={(event) =>
                  setProviderForm((current) => ({ ...current, connectionId: event.target.value }))
                }
              />
            </label>
            <label>
              <span>Outbound Voice Profile</span>
              <input
                aria-label="Outbound Voice Profile"
                value={providerForm.outboundVoiceProfileId}
                onChange={(event) =>
                  setProviderForm((current) => ({
                    ...current,
                    outboundVoiceProfileId: event.target.value
                  }))
                }
              />
            </label>
            <label>
              <span>Default Caller Number</span>
              <input
                aria-label="Default Caller Number"
                value={providerForm.defaultFromNumber}
                onChange={(event) =>
                  setProviderForm((current) => ({
                    ...current,
                    defaultFromNumber: event.target.value
                  }))
                }
              />
            </label>
            <label>
              <span>Daily Spend Limit</span>
              <input
                aria-label="Daily Spend Limit"
                type="number"
                value={providerForm.dailySpendLimit}
                onChange={(event) =>
                  setProviderForm((current) => ({
                    ...current,
                    dailySpendLimit: Number(event.target.value || 0)
                  }))
                }
              />
            </label>
            <label>
              <span>Concurrent Call Limit</span>
              <input
                aria-label="Concurrent Call Limit"
                type="number"
                value={providerForm.concurrentCallLimit}
                onChange={(event) =>
                  setProviderForm((current) => ({
                    ...current,
                    concurrentCallLimit: Number(event.target.value || 0)
                  }))
                }
              />
            </label>
          </div>
          <div className="action-row">
            <button className="button secondary" type="button" onClick={() => void handleTelnyxBootstrap()}>
              Bootstrap in Telnyx
            </button>
            <button className="button secondary" type="button" onClick={() => void handleTelnyxDiscovery()}>
              Discover from Telnyx
            </button>
            <button className="button primary" type="button" onClick={handleProviderSave}>
              Save Provider
            </button>
          </div>
          <div className="stack-list">
            <div className="stack-item">
              <strong>Discovery Status</strong>
              <span>{telnyxDiscovery.status}</span>
            </div>
            <div className="stack-item">
              <strong>Discovery Message</strong>
              <span>{telnyxDiscovery.message}</span>
            </div>
            {telnyxDiscovery.resourceCounts ? (
              <div className="stack-item">
                <strong>Telnyx Inventory</strong>
                <span>
                  {telnyxDiscovery.resourceCounts.credentialConnections} connections / {telnyxDiscovery.resourceCounts.outboundVoiceProfiles} voice profiles / {telnyxDiscovery.resourceCounts.phoneNumbers} numbers / {telnyxDiscovery.resourceCounts.verifiedNumbers} verified
                </span>
              </div>
            ) : null}
          </div>
          <div className="stack-list">
            {providers.length === 0 ? (
              <p className="empty-state">No provider saved yet.</p>
            ) : (
              providers.map((item) => (
                <div key={item.connectionId} className="stack-item">
                  <strong>{item.connectionId}</strong>
                  <span>{item.outboundVoiceProfileId}</span>
                  <span>{item.defaultFromNumber}</span>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Runtime / Public Routing</h2>
              <p>Persist internal project IDs, public routing, and default OpenAI voice-agent runtime settings inside the control plane.</p>
            </div>
            <span className="badge">Runtime</span>
          </div>
          <form ref={runtimeSettingsElementRef} className="field-grid">
            <label>
              <span>Default Project ID</span>
              <input
                aria-label="Default Project ID"
                name="defaultProjectId"
                value={runtimeSettingsForm.defaultProjectId}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    defaultProjectId: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>OpenAI Project ID</span>
              <input
                aria-label="OpenAI Project ID"
                name="openAiProjectId"
                value={runtimeSettingsForm.openAiProjectId}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    openAiProjectId: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>API Public Base URL</span>
              <input
                aria-label="API Public Base URL"
                name="apiPublicBaseUrl"
                value={runtimeSettingsForm.apiPublicBaseUrl}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    apiPublicBaseUrl: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>Voice Gateway Public Base URL</span>
              <input
                aria-label="Voice Gateway Public Base URL"
                name="voiceGatewayPublicBaseUrl"
                value={runtimeSettingsForm.voiceGatewayPublicBaseUrl}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    voiceGatewayPublicBaseUrl: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>Test Target Number 1</span>
              <input
                aria-label="Test Target Number 1"
                name="testTargetNumber1"
                value={runtimeSettingsForm.testTargetNumber1}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    testTargetNumber1: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>Test Target Number 2</span>
              <input
                aria-label="Test Target Number 2"
                name="testTargetNumber2"
                value={runtimeSettingsForm.testTargetNumber2}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    testTargetNumber2: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>Realtime Model</span>
              <input
                aria-label="Realtime Model"
                name="voiceRuntimeModel"
                value={runtimeSettingsForm.voiceRuntimeModel}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    voiceRuntimeModel: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>Realtime Voice</span>
              <input
                aria-label="Realtime Voice"
                name="voiceRuntimeVoice"
                value={runtimeSettingsForm.voiceRuntimeVoice}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    voiceRuntimeVoice: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>Realtime Language</span>
              <input
                aria-label="Realtime Language"
                name="voiceRuntimeLanguage"
                value={runtimeSettingsForm.voiceRuntimeLanguage}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    voiceRuntimeLanguage: event.target.value
                  })
                }
              />
            </label>
            <label>
              <span>Default Agent Name</span>
              <input
                aria-label="Default Agent Name"
                name="voiceAgentName"
                value={runtimeSettingsForm.voiceAgentName}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    voiceAgentName: event.target.value
                  })
                }
              />
            </label>
            <label className="field-span">
              <span>Default Agent Instructions</span>
              <textarea
                aria-label="Default Agent Instructions"
                name="voiceAgentInstructions"
                value={runtimeSettingsForm.voiceAgentInstructions}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    voiceAgentInstructions: event.target.value
                  })
                }
              />
            </label>
            <label className="field-span">
              <span>Initial Sideband Response</span>
              <textarea
                aria-label="Initial Sideband Response"
                name="voiceInitialResponse"
                value={runtimeSettingsForm.voiceInitialResponse}
                onChange={(event) =>
                  updateRuntimeSettingsForm({
                    voiceInitialResponse: event.target.value
                  })
                }
              />
            </label>
          </form>
          <div className="action-row">
            <button className="button primary" type="button" onClick={handleRuntimeSettingsSave}>
              Save Runtime Settings
            </button>
          </div>
          <div className="stack-list">
            <div className="stack-item">
              <strong>Default Project ID</strong>
              <span>{runtimeSettingsForm.defaultProjectId || "not set"}</span>
            </div>
            <div className="stack-item">
              <strong>OpenAI Project</strong>
              <span>{runtimeSettingsForm.openAiProjectId || "not set"}</span>
            </div>
            <div className="stack-item">
              <strong>API Public Base URL</strong>
              <span>{runtimeSettingsForm.apiPublicBaseUrl || "not set"}</span>
            </div>
            <div className="stack-item">
              <strong>Voice Gateway Public Base URL</strong>
              <span>{runtimeSettingsForm.voiceGatewayPublicBaseUrl || "not set"}</span>
            </div>
            <div className="stack-item">
              <strong>Realtime Runtime</strong>
              <span>
                {runtimeSettingsForm.voiceRuntimeModel || "gpt-realtime"} /{" "}
                {runtimeSettingsForm.voiceRuntimeVoice || "alloy"} /{" "}
                {runtimeSettingsForm.voiceRuntimeLanguage || "de"}
              </span>
            </div>
            <div className="stack-item">
              <strong>Default Agent</strong>
              <span>{runtimeSettingsForm.voiceAgentName || "Closer DE"}</span>
            </div>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>API Keys & Secrets</h2>
              <p>Store readiness state for OpenAI, Telnyx, and webhook signing.</p>
            </div>
            <span className="badge">Secrets</span>
          </div>
          <div className="field-grid">
            <label>
              <span>Secret</span>
              <select
                aria-label="Secret"
                value={secretName}
                onChange={(event) => setSecretName(event.target.value as SecretRecord["name"])}
              >
                <option value="OPENAI_API_KEY">OPENAI_API_KEY</option>
                <option value="OPENAI_WEBHOOK_SECRET">OPENAI_WEBHOOK_SECRET</option>
                <option value="TELNYX_API_KEY">TELNYX_API_KEY</option>
                <option value="TELNYX_PUBLIC_KEY">TELNYX_PUBLIC_KEY</option>
                <option value="WEBHOOK_SHARED_SECRET">WEBHOOK_SHARED_SECRET</option>
              </select>
            </label>
            <label>
              <span>Secret Value</span>
              <input
                aria-label="Secret Value"
                type="password"
                value={secretValue}
                onChange={(event) => setSecretValue(event.target.value)}
              />
            </label>
          </div>
          <div className="action-row">
            <button className="button primary" type="button" onClick={handleSecretSave}>
              Save Secret
            </button>
          </div>
          <div className="stack-list">
            {secrets.map((item) => {
              const runtimeItem = secretRuntimeState.find(
                (candidate) => candidate.name === item.name
              );

              return (
                <div key={item.name} className="stack-item">
                  <strong>{item.name}</strong>
                  <span>{item.scope}</span>
                  <span className={getSecretBadgeClass(item.status)}>{item.status}</span>
                  {runtimeItem ? <span>{runtimeItem.source}</span> : null}
                  {runtimeItem ? <span>{runtimeItem.message}</span> : null}
                </div>
              );
            })}
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Live Runtime Requirements</h2>
              <p>Shows what the running Voice Gateway still needs from env or 1Password before Phase 1 can go live.</p>
            </div>
            <span className={liveAudit.overall === "PASS" ? "badge success" : "badge muted"}>
              {liveAudit.overall}
            </span>
          </div>
          <div className="stack-list">
            {liveRuntime.providers.map((item) => (
              <div key={item.provider} className="stack-item">
                <strong>{item.provider}</strong>
                <span>{item.configured ? "configured" : "missing key"}</span>
                {item.provider === "telnyx" ? (
                  <span>
                    {item.liveRuntimeReady
                      ? "runtime ready"
                      : `missing fields: ${(item.missingRuntimeFields ?? []).join(", ") || "none"}`}
                  </span>
                ) : (
                  <>
                    <span>required secrets: {item.requiredSecrets.join(", ")}</span>
                    <span>{item.webhookEndpointUrl ?? "OpenAI webhook endpoint unresolved"}</span>
                    <span>
                      {(item.runtimeConfig?.model ?? "gpt-realtime")} /{" "}
                      {(item.runtimeConfig?.voice ?? "alloy")} /{" "}
                      {(item.runtimeConfig?.language ?? "de")}
                    </span>
                    <span>{item.runtimeConfig?.agentName ?? "Closer DE"}</span>
                    <span>
                      {item.runtimeConfig?.hasExplicitInstructions
                        ? "explicit instructions"
                        : "default instructions fallback"}
                    </span>
                    <span>
                      {item.runtimeConfig?.hasExplicitInitialResponse
                        ? "explicit sideband response"
                        : "default sideband response fallback"}
                    </span>
                  </>
                )}
              </div>
            ))}
            {liveRuntime.runtimeSecrets?.map((item) => (
              <div key={item.name} className="stack-item">
                <strong>{item.name}</strong>
                <span>{item.source}</span>
                <span>{item.message}</span>
              </div>
            ))}
            {liveRuntime.publicRouting ? (
              <>
                <div className="stack-item">
                  <strong>OpenAI SIP URI</strong>
                  <span>{liveRuntime.publicRouting.openAiSipUri ?? "unresolved"}</span>
                </div>
                <div className="stack-item">
                  <strong>OpenAI Webhook URL</strong>
                  <span>{liveRuntime.publicRouting.openAiWebhookEventUrl ?? "unresolved"}</span>
                </div>
                <div className="stack-item">
                  <strong>Telnyx Event Webhook URL</strong>
                  <span>{liveRuntime.publicRouting.telnyxEventsWebhookUrl ?? "unresolved"}</span>
                </div>
              </>
            ) : null}
            {liveAudit.checks.map((item) => (
              <div key={item.id} className="stack-item">
                <strong>{item.id}</strong>
                <span>{item.level}</span>
                <span>{item.message}</span>
              </div>
            ))}
            {liveAudit.finishedAt ? (
              <div className="stack-item">
                <strong>Last Audit</strong>
                <span>{liveAudit.finishedAt}</span>
              </div>
            ) : null}
          </div>
          <div className="action-row">
            <button className="button secondary" type="button" onClick={() => void handleRunLiveAudit()}>
              Run Live Runtime Audit
            </button>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Public Routing Manifest</h2>
              <p>Copy-ready external routing targets for OpenAI SIP and Telnyx webhooks derived from the current runtime.</p>
            </div>
            <span className={routingManifest.overall === "ready" ? "badge success" : "badge muted"}>
              {routingManifest.overall}
            </span>
          </div>
          <div className="stack-list">
            <div className="stack-item">
              <strong>OpenAI Project</strong>
              <span>{routingManifest.openAi.projectId ?? "unresolved"}</span>
            </div>
            <div className="stack-item">
              <strong>OpenAI SIP URI</strong>
              <span>{routingManifest.openAi.sipUri ?? "unresolved"}</span>
            </div>
            <div className="stack-item">
              <strong>OpenAI Webhook URL</strong>
              <span>{routingManifest.openAi.webhookEventUrl ?? "unresolved"}</span>
            </div>
            <div className="stack-item">
              <strong>OpenAI Webhook Secret</strong>
              <span>{routingManifest.openAi.webhookSecretConfigured ? "configured" : "missing"}</span>
            </div>
            <div className="stack-item">
              <strong>Telnyx Event Webhook URL</strong>
              <span>{routingManifest.telnyx.eventsWebhookUrl ?? "unresolved"}</span>
            </div>
            <div className="stack-item">
              <strong>Telnyx Connection</strong>
              <span>{routingManifest.telnyx.connectionId ?? "unresolved"}</span>
            </div>
            <div className="stack-item">
              <strong>Telnyx Voice Profile</strong>
              <span>{routingManifest.telnyx.outboundVoiceProfileId ?? "unresolved"}</span>
            </div>
            <div className="stack-item">
              <strong>Telnyx Caller Number</strong>
              <span>{routingManifest.telnyx.defaultCallerNumber ?? "unresolved"}</span>
            </div>
            {routingManifest.missing.length > 0 ? (
              <div className="stack-item">
                <strong>Missing Inputs</strong>
                <span>{routingManifest.missing.join(", ")}</span>
              </div>
            ) : null}
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Public Reachability Audit</h2>
              <p>Checks whether the derived public OpenAI and Telnyx webhook targets are actually reachable from the running stack.</p>
            </div>
            <span
              className={
                publicRoutingAudit.overall === "PASS"
                  ? "badge success"
                  : publicRoutingAudit.overall === "WARN"
                    ? "badge"
                    : "badge muted"
              }
            >
              {publicRoutingAudit.overall}
            </span>
          </div>
          <div className="stack-list">
            {publicRoutingAudit.checks.length === 0 ? (
              <p className="empty-state">Run the public routing audit to validate the current external webhook edges.</p>
            ) : (
              publicRoutingAudit.checks.map((item) => (
                <div key={item.id} className="stack-item">
                  <strong>{item.id}</strong>
                  <span>{item.level}</span>
                  <span>{item.message}</span>
                </div>
              ))
            )}
            {"finishedAt" in publicRoutingAudit && publicRoutingAudit.finishedAt ? (
              <div className="stack-item">
                <strong>Last Audit</strong>
                <span>{publicRoutingAudit.finishedAt}</span>
              </div>
            ) : null}
          </div>
          <div className="action-row">
            <button className="button secondary" type="button" onClick={() => void handleRunPublicRoutingAudit()}>
              Run Public Reachability Audit
            </button>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>Runtime Profile Lint</h2>
              <p>Checks `.env` plus the selected `.env.1password` profile file without requiring a live 1Password session.</p>
            </div>
            <span
              className={
                runtimeProfileLint.overall === "PASS"
                  ? "badge success"
                  : runtimeProfileLint.overall === "WARN"
                    ? "badge"
                    : "badge muted"
              }
            >
              {runtimeProfileLint.overall}
            </span>
          </div>
          <div className="field-grid">
            <label>
              <span>Runtime Profile Name</span>
              <input
                aria-label="Runtime Profile Name"
                value={runtimeProfileName}
                onChange={(event) => setRuntimeProfileName(event.target.value)}
              />
            </label>
          </div>
          <div className="stack-list">
            <div className="stack-item">
              <strong>Last Sync</strong>
              <span>{runtimeProfileSync.message}</span>
            </div>
            <div className="stack-item">
              <strong>Last Export</strong>
              <span>{runtimeProfileExport.message}</span>
            </div>
            {runtimeProfileLint.sharedEnvFile ? (
              <div className="stack-item">
                <strong>Shared Env</strong>
                <span>{runtimeProfileLint.sharedEnvFile}</span>
              </div>
            ) : null}
            {runtimeProfileLint.profileEnvFile ? (
              <div className="stack-item">
                <strong>Profile Env</strong>
                <span>{runtimeProfileLint.profileEnvFile}</span>
              </div>
            ) : null}
            {runtimeProfileLint.checks.map((item) => (
              <div key={item.id} className="stack-item">
                <strong>{item.id}</strong>
                <span>{item.level}</span>
                <span>{item.message}</span>
              </div>
            ))}
            {runtimeProfileSync.syncedSecrets.length > 0 ? (
              <div className="stack-item">
                <strong>Synced Secrets</strong>
                <span>{runtimeProfileSync.syncedSecrets.join(", ")}</span>
              </div>
            ) : null}
            {runtimeProfileSync.missingRuntimeFields.length > 0 ? (
              <div className="stack-item">
                <strong>Missing Provider Fields</strong>
                <span>{runtimeProfileSync.missingRuntimeFields.join(", ")}</span>
              </div>
            ) : null}
            {runtimeProfileExport.exportedSecrets.length > 0 ? (
              <div className="stack-item">
                <strong>Exported Secrets</strong>
                <span>{runtimeProfileExport.exportedSecrets.join(", ")}</span>
              </div>
            ) : null}
            {runtimeProfileExport.exportedRuntimeFields.length > 0 ? (
              <div className="stack-item">
                <strong>Exported Runtime Fields</strong>
                <span>{runtimeProfileExport.exportedRuntimeFields.join(", ")}</span>
              </div>
            ) : null}
            {runtimeProfileExport.skippedSecrets.length > 0 ? (
              <div className="stack-item">
                <strong>Skipped Secrets</strong>
                <span>{runtimeProfileExport.skippedSecrets.join(", ")}</span>
              </div>
            ) : null}
            {runtimeProfileExport.createdProfileEnvFile ? (
              <div className="stack-item">
                <strong>Profile File</strong>
                <span>Created during export.</span>
              </div>
            ) : null}
          </div>
          <div className="action-row">
            <button
              className="button secondary"
              type="button"
              onClick={() => void handleRunRuntimeProfileLint()}
            >
              Run Runtime Profile Lint
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => void handleSyncRuntimeProfile()}
            >
              Sync Runtime Profile
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => void handleExportRuntimeProfile()}
            >
              Export Runtime Profile
            </button>
          </div>
        </article>

        <article className="card" id="workflows">
          <div className="card-header">
            <div>
              <h2>Workflows & Automations</h2>
              <p>Create the callback and retry rules that will later attach to the agent.</p>
            </div>
            <span className="badge">Rules</span>
          </div>
          <div className="field-grid">
            <label>
              <span>Workflow ID</span>
              <input
                aria-label="Workflow ID"
                value={workflowForm.id}
                onChange={(event) =>
                  setWorkflowForm((current) => ({ ...current, id: event.target.value }))
                }
              />
            </label>
            <label>
              <span>Workflow Name</span>
              <input
                aria-label="Workflow Name"
                value={workflowForm.name}
                onChange={(event) =>
                  setWorkflowForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </label>
            <label>
              <span>Trigger Event</span>
              <select
                aria-label="Trigger Event"
                value={workflowForm.triggerEvent}
                onChange={(event) =>
                  setWorkflowForm((current) => ({
                    ...current,
                    triggerEvent: event.target.value
                  }))
                }
              >
                <option value="call.no_answer">call.no_answer</option>
                <option value="call.interested">call.interested</option>
                <option value="call.dnc">call.dnc</option>
                <option value="call.error">call.error</option>
              </select>
            </label>
            <label>
              <span>Delay Minutes</span>
              <input
                aria-label="Delay Minutes"
                type="number"
                value={workflowForm.delayMinutes}
                onChange={(event) =>
                  setWorkflowForm((current) => ({
                    ...current,
                    delayMinutes: Number(event.target.value || 0)
                  }))
                }
              />
            </label>
          </div>
          <div className="action-row">
            <button className="button primary" type="button" onClick={handleWorkflowSave}>
              Save Workflow
            </button>
          </div>
          <div className="stack-list">
            {workflows.length === 0 ? (
              <p className="empty-state">No workflow saved yet.</p>
            ) : (
              workflows.map((item) => (
                <div key={item.id} className="stack-item">
                  <strong>{item.id}</strong>
                  <span>{item.name}</span>
                  <span>
                    {item.triggerEvent} / {item.delayMinutes} min
                  </span>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h2>API / Webhooks / Integrations</h2>
              <p>Capture outbound delivery destinations before CRM adapters arrive.</p>
            </div>
            <span className="badge">Webhooks</span>
          </div>
          <div className="field-grid">
            <label>
              <span>Webhook ID</span>
              <input
                aria-label="Webhook ID"
                value={webhookForm.id}
                onChange={(event) =>
                  setWebhookForm((current) => ({ ...current, id: event.target.value }))
                }
              />
            </label>
            <label>
              <span>Webhook Name</span>
              <input
                aria-label="Webhook Name"
                value={webhookForm.name}
                onChange={(event) =>
                  setWebhookForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </label>
            <label className="field-span">
              <span>Webhook URL</span>
              <input
                aria-label="Webhook URL"
                value={webhookForm.url}
                onChange={(event) =>
                  setWebhookForm((current) => ({ ...current, url: event.target.value }))
                }
              />
            </label>
            <label>
              <span>Auth Type</span>
              <select
                aria-label="Auth Type"
                value={webhookForm.authType}
                onChange={(event) =>
                  setWebhookForm((current) => ({
                    ...current,
                    authType: event.target.value as WebhookRecord["authType"]
                  }))
                }
              >
                <option value="bearer">bearer</option>
                <option value="none">none</option>
              </select>
            </label>
          </div>
          <div className="action-row">
            <button className="button primary" type="button" onClick={handleWebhookSave}>
              Save Webhook
            </button>
          </div>
          <div className="stack-list">
            {webhooks.length === 0 ? (
              <p className="empty-state">No webhook saved yet.</p>
            ) : (
              webhooks.map((item) => (
                <div key={item.id} className="stack-item">
                  <strong>{item.id}</strong>
                  <span>{item.url}</span>
                  <span>{item.authType}</span>
                </div>
              ))
            )}
          </div>
        </article>
      </section>
    </>
  );
}
