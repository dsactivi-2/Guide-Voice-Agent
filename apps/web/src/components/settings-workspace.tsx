"use client";

import { useEffect, useState } from "react";
import {
  resetControlPlaneDemo,
  type ProviderRecord,
  type SecretRecord,
  type WebhookRecord,
  type WorkflowRecord
} from "./control-plane-demo";
import {
  loadControlPlaneData,
  resetControlPlaneData,
  saveProviderViaControlPlane,
  saveSecretViaControlPlane,
  saveWebhookViaControlPlane,
  saveWorkflowViaControlPlane
} from "./control-plane-service";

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

export function SettingsWorkspace() {
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [secrets, setSecrets] = useState<SecretRecord[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [providerForm, setProviderForm] = useState(initialProvider);
  const [secretName, setSecretName] = useState<SecretRecord["name"]>("OPENAI_API_KEY");
  const [secretValue, setSecretValue] = useState("");
  const [workflowForm, setWorkflowForm] = useState(initialWorkflow);
  const [webhookForm, setWebhookForm] = useState(initialWebhook);
  const [notice, setNotice] = useState("Demo mode uses local browser storage until the API runtime is attached.");

  useEffect(() => {
    void refreshControlPlane();
  }, []);

  async function refreshControlPlane() {
    const data = await loadControlPlaneData();
    setProviders(data.providers);
    setSecrets(data.secrets);
    setWorkflows(data.workflows);
    setWebhooks(data.webhooks);
    setNotice(
      data.mode === "api"
        ? "Connected to the API control plane."
        : "API unavailable. Using local browser fallback."
    );
  }

  async function handleProviderSave() {
    const result = await saveProviderViaControlPlane(providerForm);
    setProviders(result.items);
    setNotice(
      result.mode === "api"
        ? `Saved provider ${providerForm.connectionId} via API.`
        : `Saved provider ${providerForm.connectionId} in local fallback mode.`
    );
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
    setSecretValue("");
    setNotice(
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
    setWorkflows(result.items);
    setWorkflowForm(initialWorkflow);
    setNotice(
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
    setWebhooks(result.items);
    setWebhookForm(initialWebhook);
    setNotice(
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

    await refreshControlPlane();
    setProviderForm(initialProvider);
    setWorkflowForm(initialWorkflow);
    setWebhookForm(initialWebhook);
    setSecretName("OPENAI_API_KEY");
    setSecretValue("");
    setNotice(
      result.mode === "api" ? "Reset control plane data via API." : "Reset local demo data."
    );
  }

  return (
    <>
      <section className="hero">
        <div className="hero-actions">
          <div>
            <h1>Settings</h1>
            <p className="list-copy">
              Configure live-control building blocks instead of static cards. This MVP runs in
              local browser storage and stays usable even when the separate API service is offline.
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
              Reset Demo Data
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
                  setProviderForm({ ...providerForm, connectionId: event.target.value })
                }
              />
            </label>
            <label>
              <span>Outbound Voice Profile</span>
              <input
                aria-label="Outbound Voice Profile"
                value={providerForm.outboundVoiceProfileId}
                onChange={(event) =>
                  setProviderForm({ ...providerForm, outboundVoiceProfileId: event.target.value })
                }
              />
            </label>
            <label>
              <span>Default Caller Number</span>
              <input
                aria-label="Default Caller Number"
                value={providerForm.defaultFromNumber}
                onChange={(event) =>
                  setProviderForm({ ...providerForm, defaultFromNumber: event.target.value })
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
                  setProviderForm({
                    ...providerForm,
                    dailySpendLimit: Number(event.target.value || 0)
                  })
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
                  setProviderForm({
                    ...providerForm,
                    concurrentCallLimit: Number(event.target.value || 0)
                  })
                }
              />
            </label>
          </div>
          <div className="action-row">
            <button className="button primary" type="button" onClick={handleProviderSave}>
              Save Provider
            </button>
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
                <option value="TELNYX_API_KEY">TELNYX_API_KEY</option>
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
            {secrets.map((item) => (
              <div key={item.name} className="stack-item">
                <strong>{item.name}</strong>
                <span>{item.scope}</span>
                <span className={item.status === "valid" ? "badge success" : "badge muted"}>
                  {item.status}
                </span>
              </div>
            ))}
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
                  setWorkflowForm({ ...workflowForm, id: event.target.value })
                }
              />
            </label>
            <label>
              <span>Workflow Name</span>
              <input
                aria-label="Workflow Name"
                value={workflowForm.name}
                onChange={(event) =>
                  setWorkflowForm({ ...workflowForm, name: event.target.value })
                }
              />
            </label>
            <label>
              <span>Trigger Event</span>
              <select
                aria-label="Trigger Event"
                value={workflowForm.triggerEvent}
                onChange={(event) =>
                  setWorkflowForm({ ...workflowForm, triggerEvent: event.target.value })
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
                  setWorkflowForm({
                    ...workflowForm,
                    delayMinutes: Number(event.target.value || 0)
                  })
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
                onChange={(event) => setWebhookForm({ ...webhookForm, id: event.target.value })}
              />
            </label>
            <label>
              <span>Webhook Name</span>
              <input
                aria-label="Webhook Name"
                value={webhookForm.name}
                onChange={(event) =>
                  setWebhookForm({ ...webhookForm, name: event.target.value })
                }
              />
            </label>
            <label className="field-span">
              <span>Webhook URL</span>
              <input
                aria-label="Webhook URL"
                value={webhookForm.url}
                onChange={(event) => setWebhookForm({ ...webhookForm, url: event.target.value })}
              />
            </label>
            <label>
              <span>Auth Type</span>
              <select
                aria-label="Auth Type"
                value={webhookForm.authType}
                onChange={(event) =>
                  setWebhookForm({
                    ...webhookForm,
                    authType: event.target.value as WebhookRecord["authType"]
                  })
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
