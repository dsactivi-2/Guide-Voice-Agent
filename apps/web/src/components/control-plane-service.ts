"use client";

import {
  loadProviders,
  loadRuntimeSettings,
  type PublicRoutingAuditRecord,
  loadSecrets,
  type LiveRuntimeAuditRecord,
  type OpenAiRuntimeValidationRecord,
  type PublicRoutingManifestRecord,
  type TelnyxProviderDiscoveryRecord,
  type TelnyxRuntimeValidationRecord,
  loadWebhooks,
  loadWorkflows,
  saveProviders,
  saveRuntimeSettings,
  saveSecrets,
  saveWebhooks,
  saveWorkflows,
  type AgentBlueprint,
  type LiveRuntimeSnapshot,
  type ProviderRecord,
  type RuntimeSecretRecord,
  type RuntimeSettingsRecord,
  type SecretRecord,
  type WebhookRecord,
  type WorkflowRecord
} from "./control-plane-demo";

const API_BASE = "http://127.0.0.1:3001";
const VOICE_GATEWAY_BASE = "http://127.0.0.1:3002";

export type RuntimeProfileLintRecord = {
  profile: string;
  sharedEnvFile: string;
  profileEnvFile: string;
  overall: "PASS" | "WARN" | "FAIL";
  checks: Array<{
    id: string;
    level: "PASS" | "WARN" | "FAIL";
    message: string;
  }>;
};

export type RuntimeProfileSyncRecord = {
  profile: string;
  status: "synced" | "missing_files";
  message: string;
  sharedEnvFile: string;
  profileEnvFile: string;
  syncedSecrets: Array<
    "OPENAI_API_KEY" | "OPENAI_WEBHOOK_SECRET" | "TELNYX_API_KEY" | "TELNYX_PUBLIC_KEY" | "WEBHOOK_SHARED_SECRET"
  >;
  runtimeSettings?: RuntimeSettingsRecord;
  providerConfig?: ProviderRecord;
  missingRuntimeFields: string[];
};

export type RuntimeProfileExportRecord = {
  profile: string;
  status: "exported" | "missing_files";
  message: string;
  sharedEnvFile: string;
  profileEnvFile: string;
  exportedSecrets: Array<
    "OPENAI_API_KEY" | "OPENAI_WEBHOOK_SECRET" | "TELNYX_API_KEY" | "TELNYX_PUBLIC_KEY" | "WEBHOOK_SHARED_SECRET"
  >;
  skippedSecrets: Array<
    "OPENAI_API_KEY" | "OPENAI_WEBHOOK_SECRET" | "TELNYX_API_KEY" | "TELNYX_PUBLIC_KEY" | "WEBHOOK_SHARED_SECRET"
  >;
  exportedRuntimeFields: string[];
  missingRuntimeFields: string[];
  createdProfileEnvFile: boolean;
};

async function requestJson(path: string, init?: RequestInit) {
  const response = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {})
    }
  });

  if (!response.ok) {
    throw new Error(`request_failed:${response.status}`);
  }

  return response.json();
}

export async function loadControlPlaneData() {
  try {
    const [providers, runtimeSettings, secrets, workflows, webhooks] = await Promise.all([
      requestJson("/settings/providers"),
      requestJson("/settings/runtime-settings"),
      requestJson("/settings/secrets"),
      requestJson("/settings/workflows"),
      requestJson("/settings/webhooks")
    ]);

    const providerItems = providers.items as ProviderRecord[];
    const runtimeSettingsItem = runtimeSettings.item as RuntimeSettingsRecord;
    const secretItems = secrets.items as SecretRecord[];
    const secretRuntimeItems = (secrets.runtimeSecrets ?? []) as RuntimeSecretRecord[];
    const workflowItems = workflows.items.map((item: WorkflowRecord & { trigger?: { event: string }; actions?: Array<{ delayMinutes?: number }> }) => ({
      id: item.id,
      name: item.name,
      scope: item.scope,
      status: item.status,
      triggerEvent: item.trigger?.event ?? "call.no_answer",
      delayMinutes: item.actions?.[0]?.delayMinutes ?? 15
    })) as WorkflowRecord[];
    const webhookItems = webhooks.items.map((item: WebhookRecord & { auth?: { type: "none" | "bearer" } }) => ({
      id: item.id,
      name: item.name,
      url: item.url,
      status: item.status,
      authType: item.auth?.type ?? "bearer"
    })) as WebhookRecord[];

    saveProviders(providerItems);
    saveRuntimeSettings(runtimeSettingsItem);
    saveSecrets(secretItems);
    saveWorkflows(workflowItems);
    saveWebhooks(webhookItems);

    return {
      mode: "api" as const,
      providers: providerItems,
      runtimeSettings: runtimeSettingsItem,
      secrets: secretItems,
      secretRuntimeState: secretRuntimeItems,
      workflows: workflowItems,
      webhooks: webhookItems
    };
  } catch {
    return {
      mode: "fallback" as const,
      providers: loadProviders(),
      runtimeSettings: loadRuntimeSettings(),
      secrets: loadSecrets(),
      secretRuntimeState: [] as RuntimeSecretRecord[],
      workflows: loadWorkflows(),
      webhooks: loadWebhooks()
    };
  }
}

export async function saveRuntimeSettingsViaControlPlane(item: RuntimeSettingsRecord) {
  try {
    const saved = (await requestJson("/settings/runtime-settings", {
      method: "POST",
      body: JSON.stringify(item)
    })) as RuntimeSettingsRecord;

    saveRuntimeSettings(saved);
    return {
      mode: "api" as const,
      item: saved
    };
  } catch {
    saveRuntimeSettings(item);
    return {
      mode: "fallback" as const,
      item
    };
  }
}

async function requestVoiceGatewayJson(path: string, init?: RequestInit) {
  const response = await fetch(`${VOICE_GATEWAY_BASE}${path}`, {
    cache: "no-store",
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {})
    }
  });

  if (!response.ok) {
    throw new Error(`voice_gateway_request_failed:${response.status}`);
  }

  return response.json();
}

export async function loadLiveRuntimeSnapshot() {
  try {
    const snapshot = (await requestJson("/settings/live-runtime/snapshot", {
      method: "GET"
    })) as Omit<LiveRuntimeSnapshot, "mode">;

    return {
      mode: "api" as const,
      ...snapshot
    };
  } catch {
    try {
      const snapshot = (await requestVoiceGatewayJson("/provider-health", {
        method: "GET"
      })) as Omit<LiveRuntimeSnapshot, "mode">;

      return {
        mode: "api" as const,
        ...snapshot
      };
    } catch {
      return {
        mode: "fallback" as const,
        providers: []
      } satisfies LiveRuntimeSnapshot;
    }
  }
}

export async function loadLiveRuntimeAudit() {
  try {
    return (await requestJson("/settings/live-runtime/audit", {
      method: "GET"
    })) as LiveRuntimeAuditRecord;
  } catch {
    return (await requestVoiceGatewayJson("/provider-health/live-audit", {
      method: "GET"
    })) as LiveRuntimeAuditRecord;
  }
}

export async function loadPublicRoutingManifest() {
  try {
    return (await requestJson("/settings/live-runtime/manifest", {
      method: "GET"
    })) as PublicRoutingManifestRecord;
  } catch {
    return (await requestVoiceGatewayJson("/provider-health/routing-manifest", {
      method: "GET"
    })) as PublicRoutingManifestRecord;
  }
}

export async function loadPublicRoutingAudit() {
  try {
    return (await requestJson("/settings/live-runtime/public-audit", {
      method: "GET"
    })) as PublicRoutingAuditRecord;
  } catch {
    return (await requestVoiceGatewayJson("/provider-health/public-audit", {
      method: "GET"
    })) as PublicRoutingAuditRecord;
  }
}

export async function loadRuntimeProfileLint(profile: string) {
  return (await requestJson(
    `/settings/runtime-profile/lint?profile=${encodeURIComponent(profile)}`,
    {
      method: "GET"
    }
  )) as RuntimeProfileLintRecord;
}

export async function syncRuntimeProfile(profile: string) {
  return (await requestJson(
    `/settings/runtime-profile/sync?profile=${encodeURIComponent(profile)}`,
    {
      method: "POST",
      body: JSON.stringify({ profile })
    }
  )) as RuntimeProfileSyncRecord;
}

export async function exportRuntimeProfile(profile: string) {
  return (await requestJson(
    `/settings/runtime-profile/export?profile=${encodeURIComponent(profile)}`,
    {
      method: "POST",
      body: JSON.stringify({ profile })
    }
  )) as RuntimeProfileExportRecord;
}

export async function validateTelnyxRuntimeViaGateway() {
  return (await requestVoiceGatewayJson("/provider-health/telnyx/validate", {
    method: "GET"
  })) as TelnyxRuntimeValidationRecord;
}

export async function validateOpenAiRuntimeViaGateway(input: {
  projectId: string;
  agentName: string;
  instructions: string;
  runtimeConfig: {
    provider: "openai";
    model: string;
    voice: string;
    transport: "sip" | "websocket";
    language: "de";
    promptVersion: string;
    toolNames: string[];
  };
  providers: ProviderRecord[];
  secrets: SecretRecord[];
  workflows: WorkflowRecord[];
}) {
  return (await requestVoiceGatewayJson("/provider-health/openai/validate", {
    method: "POST",
    body: JSON.stringify({
      projectId: input.projectId,
      agentName: input.agentName,
      instructions: input.instructions,
      runtimeConfig: input.runtimeConfig,
      providerConfigs: input.providers,
      secretDescriptors: input.secrets,
      workflowIds: input.workflows.map((item) => item.id)
    })
  })) as OpenAiRuntimeValidationRecord;
}

export async function buildSessionBlueprintViaRuntime(input: {
  projectId: string;
  agentName: string;
  instructions: string;
  runtimeConfig: {
    provider: "openai";
    model: string;
    voice: string;
    transport: "sip" | "websocket";
    language: "de";
    promptVersion: string;
    toolNames: string[];
  };
  providers: ProviderRecord[];
  secrets: SecretRecord[];
  workflows: WorkflowRecord[];
}) {
  const response = (await requestVoiceGatewayJson("/sessions/blueprint", {
    method: "POST",
    body: JSON.stringify({
      projectId: input.projectId,
      agentName: input.agentName,
      instructions: input.instructions,
      runtimeConfig: input.runtimeConfig,
      providerConfigs: input.providers,
      secretDescriptors: input.secrets,
      workflowIds: input.workflows.map((item) => item.id)
    })
  })) as {
    session: {
      connectionId: string;
      outboundVoiceProfileId: string;
      fromNumber: string;
      workflowIds: string[];
      requiredSecrets: string[];
    };
    runtime: {
      model: string;
      voice: string;
      transport: "sip" | "websocket";
    };
  };

  return {
    agentName: input.agentName,
    model: response.runtime.model,
    voice: response.runtime.voice,
    transport: response.runtime.transport,
    connectionId: response.session.connectionId,
    outboundVoiceProfileId: response.session.outboundVoiceProfileId,
    fromNumber: response.session.fromNumber,
    workflowIds: response.session.workflowIds,
    requiredSecrets: response.session.requiredSecrets
  } satisfies AgentBlueprint;
}

export async function saveProviderViaControlPlane(input: ProviderRecord) {
  try {
    const saved = (await requestJson("/settings/providers", {
      method: "POST",
      body: JSON.stringify(input)
    })) as ProviderRecord;
    const next = [saved];
    saveProviders(next);
    return {
      mode: "api" as const,
      items: next
    };
  } catch {
    const next = [input];
    saveProviders(next);
    return {
      mode: "fallback" as const,
      items: next
    };
  }
}

export async function discoverTelnyxProviderViaControlPlane() {
  const result = (await requestJson("/settings/providers/telnyx/discover", {
    method: "POST",
    body: JSON.stringify({})
  })) as TelnyxProviderDiscoveryRecord;

  if (result.providerConfig) {
    saveProviders([result.providerConfig]);
  }

  return result;
}

export async function bootstrapTelnyxProviderViaControlPlane(input?: {
  connectionName?: string;
  profileName?: string;
}) {
  const result = (await requestJson("/settings/providers/telnyx/bootstrap", {
    method: "POST",
    body: JSON.stringify(input ?? {})
  })) as TelnyxProviderDiscoveryRecord;

  if (result.providerConfig) {
    saveProviders([result.providerConfig]);
  }

  return result;
}

export async function saveSecretViaControlPlane(input: {
  name: SecretRecord["name"];
  scope: SecretRecord["scope"];
  value: string;
}) {
  try {
    await requestJson("/settings/secrets", {
      method: "POST",
      body: JSON.stringify(input)
    });
    const refreshed = (await requestJson("/settings/secrets")) as {
      items: SecretRecord[];
      runtimeSecrets?: RuntimeSecretRecord[];
    };
    const next = refreshed.items as SecretRecord[];
    saveSecrets(next);
    return {
      mode: "api" as const,
      items: next,
      secretRuntimeState: (refreshed.runtimeSecrets ?? []) as RuntimeSecretRecord[]
    };
  } catch {
    const saved: SecretRecord = {
      name: input.name,
      scope: input.scope,
      status: "valid"
    };
    const next = loadSecrets().map((item) => (item.name === saved.name ? saved : item));
    saveSecrets(next);
    return {
      mode: "fallback" as const,
      items: next,
      secretRuntimeState: [] as RuntimeSecretRecord[]
    };
  }
}

export async function saveWorkflowViaControlPlane(input: WorkflowRecord) {
  const payload = {
    id: input.id,
    name: input.name,
    scope: input.scope,
    status: input.status,
    trigger: {
      event: input.triggerEvent
    },
    actions: [
      {
        type: "schedule_callback",
        delayMinutes: input.delayMinutes
      }
    ]
  };

  try {
    await requestJson("/settings/workflows", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    const next = [input, ...loadWorkflows().filter((item) => item.id !== input.id)];
    saveWorkflows(next);
    return {
      mode: "api" as const,
      items: next
    };
  } catch {
    const next = [input, ...loadWorkflows().filter((item) => item.id !== input.id)];
    saveWorkflows(next);
    return {
      mode: "fallback" as const,
      items: next
    };
  }
}

export async function saveWebhookViaControlPlane(input: WebhookRecord) {
  const payload = {
    id: input.id,
    name: input.name,
    url: input.url,
    status: input.status,
    eventTypes: ["call.completed"],
    auth: {
      type: input.authType
    }
  };

  try {
    await requestJson("/settings/webhooks", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    const next = [input, ...loadWebhooks().filter((item) => item.id !== input.id)];
    saveWebhooks(next);
    return {
      mode: "api" as const,
      items: next
    };
  } catch {
    const next = [input, ...loadWebhooks().filter((item) => item.id !== input.id)];
    saveWebhooks(next);
    return {
      mode: "fallback" as const,
      items: next
    };
  }
}

export async function resetControlPlaneData() {
  try {
    await requestJson("/settings/reset", {
      method: "POST",
      body: JSON.stringify({})
    });
    saveProviders([]);
    saveSecrets([
      { name: "OPENAI_API_KEY", scope: "platform", status: "missing" },
      { name: "OPENAI_WEBHOOK_SECRET", scope: "platform", status: "missing" },
      { name: "TELNYX_API_KEY", scope: "platform", status: "missing" },
      { name: "TELNYX_PUBLIC_KEY", scope: "platform", status: "missing" },
      { name: "WEBHOOK_SHARED_SECRET", scope: "platform", status: "missing" }
    ]);
    saveWorkflows([]);
    saveWebhooks([]);
    return {
      mode: "api" as const
    };
  } catch {
    return {
      mode: "fallback" as const
    };
  }
}
