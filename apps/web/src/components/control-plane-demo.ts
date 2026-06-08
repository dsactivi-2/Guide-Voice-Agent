"use client";

export type ProviderRecord = {
  provider: "telnyx";
  connectionId: string;
  outboundVoiceProfileId: string;
  defaultFromNumber: string;
  dailySpendLimit: number;
  concurrentCallLimit: number;
};

export type SecretRecord = {
  name:
    | "OPENAI_API_KEY"
    | "OPENAI_WEBHOOK_SECRET"
    | "TELNYX_API_KEY"
    | "TELNYX_PUBLIC_KEY"
    | "WEBHOOK_SHARED_SECRET";
  scope: "platform" | "project";
  status: "valid" | "missing" | "invalid" | "expiring" | "rotated";
};

export type RuntimeSecretRecord = {
  name: SecretRecord["name"];
  source:
    | "env"
    | "stored_value"
    | "stored_reference_resolved"
    | "stored_reference_unresolved"
    | "missing";
  configured: boolean;
  resolved: boolean;
  reference?: string;
  message: string;
};

export type RuntimeSettingsRecord = {
  defaultProjectId: string;
  openAiProjectId: string;
  apiPublicBaseUrl: string;
  voiceGatewayPublicBaseUrl: string;
  testTargetNumber1: string;
  testTargetNumber2: string;
  voiceRuntimeModel: string;
  voiceRuntimeVoice: string;
  voiceRuntimeLanguage: string;
  voiceAgentName: string;
  voiceAgentInstructions: string;
  voiceInitialResponse: string;
};

export type WorkflowRecord = {
  id: string;
  name: string;
  scope: "platform" | "project";
  status: "draft" | "active";
  triggerEvent: string;
  delayMinutes: number;
};

export type WebhookRecord = {
  id: string;
  name: string;
  url: string;
  status: "active" | "disabled";
  authType: "none" | "bearer";
};

export type TelnyxProviderDiscoveryRecord = {
  status:
    | "ready"
    | "missing_api_key"
    | "invalid_key_format"
    | "invalid_credentials"
    | "missing_resources"
    | "ambiguous_resources"
    | "provider_error";
  message: string;
  checkedAt: string;
  providerConfig?: ProviderRecord;
  resourceCounts: {
    credentialConnections: number;
    outboundVoiceProfiles: number;
    phoneNumbers: number;
    verifiedNumbers: number;
  };
  createdResources?: {
    credentialConnectionId?: string;
    outboundVoiceProfileId?: string;
  };
};

export type AgentBlueprint = {
  agentName: string;
  model: string;
  voice: string;
  transport: "sip" | "websocket";
  connectionId: string;
  outboundVoiceProfileId: string;
  fromNumber: string;
  workflowIds: string[];
  requiredSecrets: string[];
};

export type LiveRuntimeSnapshot = {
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
};

export type TelnyxRuntimeValidationRecord = {
  provider: "telnyx";
  status:
    | "ready"
    | "missing_api_key"
    | "invalid_key_format"
    | "missing_runtime_fields"
    | "invalid_credentials"
    | "resource_missing"
    | "provider_error";
  message: string;
  checkedAt: string;
  matchedConnection: boolean;
  matchedOutboundVoiceProfile: boolean;
  matchedCallerNumber: boolean;
  callerNumberSource: "phone_numbers" | "verified_numbers" | null;
  resourceCounts: {
    phoneNumbers: number;
    verifiedNumbers: number;
  };
};

export type OpenAiRuntimeValidationRecord = {
  provider: "openai";
  status: "ready" | "missing_api_key" | "invalid_credentials" | "provider_error";
  message: string;
  checkedAt: string;
  sessionType?: string;
  clientSecretExpiresAt?: number;
};

export type LiveRuntimeAuditRecord = {
  startedAt: string;
  finishedAt: string;
  overall: "PASS" | "WARN" | "FAIL" | "PASS_WITH_GAPS";
  checks: Array<{
    id: string;
    level: "PASS" | "WARN" | "FAIL" | "PASS_WITH_GAPS";
    message: string;
    details?: Record<string, unknown>;
  }>;
};

export type PublicRoutingManifestRecord = {
  overall: "ready" | "partial";
  openAi: {
    projectId: string | null;
    sipUri: string | null;
    webhookEventUrl: string | null;
    webhookSecretConfigured: boolean;
  };
  telnyx: {
    eventsWebhookUrl: string | null;
    connectionId: string | null;
    outboundVoiceProfileId: string | null;
    defaultCallerNumber: string | null;
  };
  missing: string[];
};

export type PublicRoutingAuditRecord = {
  startedAt: string;
  finishedAt: string;
  overall: "PASS" | "WARN" | "FAIL";
  checks: Array<{
    id: string;
    level: "PASS" | "WARN" | "FAIL";
    message: string;
    details?: Record<string, unknown>;
  }>;
};

const STORAGE_KEYS = {
  providers: "voicesales.providers",
  runtimeSettings: "voicesales.runtimeSettings",
  secrets: "voicesales.secrets",
  workflows: "voicesales.workflows",
  webhooks: "voicesales.webhooks"
} as const;

const defaultSecrets: SecretRecord[] = [
  { name: "OPENAI_API_KEY", scope: "platform", status: "missing" },
  { name: "OPENAI_WEBHOOK_SECRET", scope: "platform", status: "missing" },
  { name: "TELNYX_API_KEY", scope: "platform", status: "missing" },
  { name: "TELNYX_PUBLIC_KEY", scope: "platform", status: "missing" },
  { name: "WEBHOOK_SHARED_SECRET", scope: "platform", status: "missing" }
];

const defaultRuntimeSettings: RuntimeSettingsRecord = {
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

function isBrowser() {
  return typeof window !== "undefined";
}

function readJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) {
    return fallback;
  }

  const raw = window.localStorage.getItem(key);
  if (!raw) {
    return fallback;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  if (!isBrowser()) {
    return;
  }

  window.localStorage.setItem(key, JSON.stringify(value));
}

export function loadProviders() {
  return readJson<ProviderRecord[]>(STORAGE_KEYS.providers, []);
}

export function saveProviders(items: ProviderRecord[]) {
  writeJson(STORAGE_KEYS.providers, items);
}

export function loadSecrets() {
  return readJson<SecretRecord[]>(STORAGE_KEYS.secrets, defaultSecrets);
}

export function loadRuntimeSettings() {
  return readJson<RuntimeSettingsRecord>(STORAGE_KEYS.runtimeSettings, defaultRuntimeSettings);
}

export function saveRuntimeSettings(item: RuntimeSettingsRecord) {
  writeJson(STORAGE_KEYS.runtimeSettings, item);
}

export function saveSecrets(items: SecretRecord[]) {
  writeJson(STORAGE_KEYS.secrets, items);
}

export function loadWorkflows() {
  return readJson<WorkflowRecord[]>(STORAGE_KEYS.workflows, []);
}

export function saveWorkflows(items: WorkflowRecord[]) {
  writeJson(STORAGE_KEYS.workflows, items);
}

export function loadWebhooks() {
  return readJson<WebhookRecord[]>(STORAGE_KEYS.webhooks, []);
}

export function saveWebhooks(items: WebhookRecord[]) {
  writeJson(STORAGE_KEYS.webhooks, items);
}

export function resetControlPlaneDemo() {
  saveProviders([]);
  saveRuntimeSettings(defaultRuntimeSettings);
  saveSecrets(defaultSecrets);
  saveWorkflows([]);
  saveWebhooks([]);
}

export function upsertByKey<T>(items: T[], next: T, getKey: (value: T) => string) {
  const key = getKey(next);
  const index = items.findIndex((item) => getKey(item) === key);

  if (index >= 0) {
    return items.map((item, itemIndex) => (itemIndex === index ? next : item));
  }

  return [next, ...items];
}

export function buildLocalBlueprint(input: {
  agentName: string;
  model: string;
  voice: string;
  transport: "sip" | "websocket";
  providers: ProviderRecord[];
  secrets: SecretRecord[];
  workflows: WorkflowRecord[];
}) {
  const provider = input.providers[0];

  if (!provider) {
    throw new Error("No Telnyx provider saved in Settings.");
  }

  const openAiReady = input.secrets.some(
    (item) => item.name === "OPENAI_API_KEY" && item.status === "valid"
  );
  const telnyxReady = input.secrets.some(
    (item) => item.name === "TELNYX_API_KEY" && item.status === "valid"
  );

  if (!openAiReady || !telnyxReady) {
    throw new Error("OpenAI and Telnyx secrets must both be valid before building.");
  }

  return {
    agentName: input.agentName,
    model: input.model,
    voice: input.voice,
    transport: input.transport,
    connectionId: provider.connectionId,
    outboundVoiceProfileId: provider.outboundVoiceProfileId,
    fromNumber: provider.defaultFromNumber,
    workflowIds: input.workflows.map((item) => item.id),
    requiredSecrets: ["OPENAI_API_KEY", "TELNYX_API_KEY"]
  } satisfies AgentBlueprint;
}
