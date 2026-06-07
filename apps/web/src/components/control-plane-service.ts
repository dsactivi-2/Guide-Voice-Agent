"use client";

import {
  loadProviders,
  loadSecrets,
  loadWebhooks,
  loadWorkflows,
  saveProviders,
  saveSecrets,
  saveWebhooks,
  saveWorkflows,
  type ProviderRecord,
  type SecretRecord,
  type WebhookRecord,
  type WorkflowRecord
} from "./control-plane-demo";

const API_BASE = "http://127.0.0.1:3001";

async function requestJson(path: string, init?: RequestInit) {
  const response = await fetch(`${API_BASE}${path}`, {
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
    const [providers, secrets, workflows, webhooks] = await Promise.all([
      requestJson("/settings/providers"),
      requestJson("/settings/secrets"),
      requestJson("/settings/workflows"),
      requestJson("/settings/webhooks")
    ]);

    const providerItems = providers.items as ProviderRecord[];
    const secretItems = secrets.items as SecretRecord[];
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
    saveSecrets(secretItems);
    saveWorkflows(workflowItems);
    saveWebhooks(webhookItems);

    return {
      mode: "api" as const,
      providers: providerItems,
      secrets: secretItems,
      workflows: workflowItems,
      webhooks: webhookItems
    };
  } catch {
    return {
      mode: "fallback" as const,
      providers: loadProviders(),
      secrets: loadSecrets(),
      workflows: loadWorkflows(),
      webhooks: loadWebhooks()
    };
  }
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

export async function saveSecretViaControlPlane(input: {
  name: SecretRecord["name"];
  scope: SecretRecord["scope"];
  value: string;
}) {
  try {
    const saved = (await requestJson("/settings/secrets", {
      method: "POST",
      body: JSON.stringify(input)
    })) as SecretRecord;
    const next = loadSecrets().map((item) => (item.name === saved.name ? saved : item));
    saveSecrets(next);
    return {
      mode: "api" as const,
      items: next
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
      items: next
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
      { name: "TELNYX_API_KEY", scope: "platform", status: "missing" },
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
