import { Buffer } from "node:buffer";
import type { LiveCallStartRequest } from "../../../packages/domain/src/index.js";

type FetchLike = typeof fetch;

export type TelnyxDialResult = {
  callControlId: string;
  callLegId: string;
  callSessionId: string;
  commandId?: string;
};

type TelnyxDialResponse = {
  data?: {
    call_control_id?: string;
    call_leg_id?: string;
    call_session_id?: string;
    command_id?: string;
  };
};

function buildTelnyxHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "content-type": "application/json"
  };
}

function buildClientState(input: {
  projectId: string;
  leadId?: string;
  agentName: string;
  workflowIds: string[];
}) {
  return Buffer.from(
    JSON.stringify({
      projectId: input.projectId,
      leadId: input.leadId,
      agentName: input.agentName,
      workflowIds: input.workflowIds
    }),
    "utf8"
  ).toString("base64");
}

function buildWebhookUrl(baseUrl: string) {
  return new URL("/calls/events/telnyx", baseUrl).toString();
}

export async function dialTelnyxLiveCall(
  input: LiveCallStartRequest,
  runtime: {
    apiKey: string;
    connectionId: string;
    fromNumber: string;
    workflowIds: string[];
    webhookUrl?: string;
  },
  fetchImpl: FetchLike = fetch
): Promise<TelnyxDialResult> {
  let response: Response;
  const payload: Record<string, unknown> = {
    connection_id: runtime.connectionId,
    from: runtime.fromNumber,
    to: input.targetNumber,
    client_state: buildClientState({
      projectId: input.projectId,
      leadId: input.leadId,
      agentName: input.agentName,
      workflowIds: runtime.workflowIds
    })
  };

  if (runtime.webhookUrl?.trim()) {
    payload.webhook_url = buildWebhookUrl(runtime.webhookUrl);
    payload.webhook_url_method = "POST";
  }

  try {
    response = await fetchImpl("https://api.telnyx.com/v2/calls", {
      method: "POST",
      headers: buildTelnyxHeaders(runtime.apiKey),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000)
    });
  } catch {
    throw new Error("telnyx_live_call_network_failed");
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error("telnyx_live_call_invalid_credentials");
  }

  if (!response.ok) {
    throw new Error(`telnyx_live_call_failed:${response.status}`);
  }

  const parsed = body as TelnyxDialResponse;
  const callControlId = parsed.data?.call_control_id;
  const callLegId = parsed.data?.call_leg_id;
  const callSessionId = parsed.data?.call_session_id;

  if (!callControlId || !callLegId || !callSessionId) {
    throw new Error("telnyx_live_call_missing_ids");
  }

  return {
    callControlId,
    callLegId,
    callSessionId,
    commandId: parsed.data?.command_id
  };
}
