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
  name: "OPENAI_API_KEY" | "TELNYX_API_KEY" | "WEBHOOK_SHARED_SECRET";
  scope: "platform" | "project";
  status: "valid" | "missing";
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

const STORAGE_KEYS = {
  providers: "voicesales.providers",
  secrets: "voicesales.secrets",
  workflows: "voicesales.workflows",
  webhooks: "voicesales.webhooks"
} as const;

const defaultSecrets: SecretRecord[] = [
  { name: "OPENAI_API_KEY", scope: "platform", status: "missing" },
  { name: "TELNYX_API_KEY", scope: "platform", status: "missing" },
  { name: "WEBHOOK_SHARED_SECRET", scope: "platform", status: "missing" }
];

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
