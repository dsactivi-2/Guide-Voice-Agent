"use client";

const API_BASE = "http://127.0.0.1:3001";

export type RuntimeCallEvent = {
  provider: "telnyx";
  eventId: string;
  externalEventType: string;
  eventType: "call_session.created" | "call_session.answered" | "call_session.completed" | "call_session.updated";
  occurredAt: string;
  callSessionId: string;
  from: string;
  to: string;
};

export type RuntimeCallRecord = {
  id: string;
  projectId: string;
  leadId?: string;
  provider: "telnyx";
  agentName: string;
  targetNumber: string;
  fromNumber: string;
  status: "queued" | "in_progress" | "completed" | "failed";
  outcome: "interested" | "no_answer" | "dnc" | "callback_requested" | "error";
  leadStatus?: "callback" | "dnc" | "converted" | "failed";
  scheduledCallbackAt?: string;
  workflowIds: string[];
  createdAt: string;
  updatedAt: string;
  events: RuntimeCallEvent[];
};

export type TestConsoleRequest = {
  projectId: string;
  leadId?: string;
  targetNumber: string;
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
  desiredOutcome: RuntimeCallRecord["outcome"];
};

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

export async function loadRuntimeCalls() {
  const response = await requestJson("/calls");
  return (response.items ?? []) as RuntimeCallRecord[];
}

export async function runTestConsoleCall(input: TestConsoleRequest) {
  return (await requestJson("/calls/test-console", {
    method: "POST",
    body: JSON.stringify(input)
  })) as RuntimeCallRecord;
}
