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
  callSessionRecordId?: string;
  callAttemptRecordId?: string;
  projectId: string;
  leadId?: string;
  provider: "telnyx";
  agentName: string;
  targetNumber: string;
  fromNumber: string;
  status: "queued" | "in_progress" | "completed" | "failed";
  outcome: "unknown" | "interested" | "no_answer" | "dnc" | "callback_requested" | "error";
  leadStatus?: "callback" | "dnc" | "converted" | "failed";
  scheduledCallbackAt?: string;
  workflowIds: string[];
  createdAt: string;
  updatedAt: string;
  events: RuntimeCallEvent[];
};

export type RuntimeCallSessionRecord = {
  id: string;
  projectId: string;
  leadId?: string;
  provider: "telnyx";
  agentName: string;
  targetNumber: string;
  fromNumber: string;
  status: "queued" | "in_progress" | "completed" | "failed";
  latestOutcome?: RuntimeCallRecord["outcome"];
  workflowIds: string[];
  providerCallSessionId?: string;
  attemptCount: number;
  latestAttemptAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type RuntimeCallAttemptRecord = {
  id: string;
  callSessionRecordId: string;
  attemptNumber: number;
  projectId: string;
  leadId?: string;
  provider: "telnyx";
  agentName: string;
  targetNumber: string;
  fromNumber: string;
  status: "queued" | "in_progress" | "completed" | "failed";
  outcome: RuntimeCallRecord["outcome"];
  leadStatus?: RuntimeCallRecord["leadStatus"];
  scheduledCallbackAt?: string;
  workflowIds: string[];
  providerCallSessionId?: string;
  startedAt: string;
  completedAt?: string;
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

export type LiveCallStartRequest = {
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

export async function loadRuntimeCallSessions() {
  const response = await requestJson("/calls/sessions");
  return (response.items ?? []) as RuntimeCallSessionRecord[];
}

export async function loadRuntimeCallAttempts() {
  const response = await requestJson("/calls/attempts");
  return (response.items ?? []) as RuntimeCallAttemptRecord[];
}

export async function runTestConsoleCall(input: TestConsoleRequest) {
  return (await requestJson("/calls/test-console", {
    method: "POST",
    body: JSON.stringify(input)
  })) as RuntimeCallRecord;
}

export async function startLiveCall(input: LiveCallStartRequest) {
  return (await requestJson("/calls/live-start", {
    method: "POST",
    body: JSON.stringify(input)
  })) as {
    call: RuntimeCallRecord;
    session: RuntimeCallSessionRecord;
    attempt: RuntimeCallAttemptRecord;
    job: {
      jobId: string;
    };
    blueprint: {
      connectionId: string;
      outboundVoiceProfileId: string;
      fromNumber: string;
      webhookUrl?: string;
    };
  };
}
