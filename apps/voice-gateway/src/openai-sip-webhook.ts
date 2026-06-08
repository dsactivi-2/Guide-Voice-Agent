import { buildDefaultVoiceRuntimeConfig } from "./config.js";
import {
  connectOpenAiSidebandSession,
  type OpenAiSidebandConnector
} from "./openai-sideband.js";

type FetchLike = typeof fetch;

export type OpenAiRealtimeIncomingCallEvent = {
  object: "event";
  id: string;
  type: "realtime.call.incoming";
  created_at: number;
  data: {
    call_id: string;
    sip_headers?: Array<{
      name: string;
      value: string;
    }>;
  };
};

export type OpenAiRealtimeWebhookEvent =
  | OpenAiRealtimeIncomingCallEvent
  | {
      object: "event";
      id: string;
      type: string;
      created_at: number;
      data?: Record<string, unknown>;
    };

export type OpenAiWebhookVerifier = (
  body: string,
  headers: Record<string, string | string[] | undefined>,
  secret: string,
  apiKey?: string
) => Promise<OpenAiRealtimeWebhookEvent>;

export type OpenAiSipWebhookResult =
  | {
      status: "accepted";
      eventType: "realtime.call.incoming";
      callId: string;
      acceptedAt: string;
      agentName: string;
      sessionType: "realtime";
      model: string;
      voice: string;
      fromHeader?: string;
      toHeader?: string;
      sidebandWebSocketUrl: string;
      sidebandStatus: "connected" | "failed";
      sidebandError?: string;
    }
  | {
      status: "ignored";
      eventType: string;
      message: string;
    };

type AcceptCallPayload = {
  type: "realtime";
  model: string;
  instructions: string;
  audio: {
    output: {
      voice: string;
    };
  };
};

type HandleOpenAiSipWebhookOptions = {
  env?: Record<string, string | undefined>;
  fetchImpl?: FetchLike;
  verifyWebhook?: OpenAiWebhookVerifier;
  sidebandConnector?: OpenAiSidebandConnector;
};

const DEFAULT_AGENT_NAME = "Closer DE";
const DEFAULT_AGENT_INSTRUCTIONS =
  "You are a German outbound closer. Keep answers short and always move the call to the next sales step.";

function buildOpenAiHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "content-type": "application/json"
  };
}

function findSipHeader(
  headers: OpenAiRealtimeIncomingCallEvent["data"]["sip_headers"],
  name: string
) {
  return headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value;
}

function isIncomingCallEvent(event: OpenAiRealtimeWebhookEvent): event is OpenAiRealtimeIncomingCallEvent {
  return event.type === "realtime.call.incoming";
}

export function buildOpenAiSipAcceptPayload(
  env: Record<string, string | undefined> = process.env
): AcceptCallPayload {
  const runtime = buildDefaultVoiceRuntimeConfig(env);
  const instructions = env.VOICE_AGENT_INSTRUCTIONS?.trim() || DEFAULT_AGENT_INSTRUCTIONS;

  return {
    type: "realtime",
    model: runtime.model,
    instructions,
    audio: {
      output: {
        voice: runtime.voice
      }
    }
  };
}

async function defaultVerifyOpenAiWebhook(
  body: string,
  headers: Record<string, string | string[] | undefined>,
  secret: string,
  apiKey = "placeholder"
) {
  const { OpenAI } = await import("openai");
  const client = new OpenAI({
    apiKey,
    webhookSecret: secret
  });
  return client.webhooks.unwrap(body, headers, secret) as Promise<OpenAiRealtimeWebhookEvent>;
}

export async function handleOpenAiSipWebhook(
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
  options: HandleOpenAiSipWebhookOptions = {}
): Promise<OpenAiSipWebhookResult> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const verifyWebhook = options.verifyWebhook ?? defaultVerifyOpenAiWebhook;
  const sidebandConnector = options.sidebandConnector;
  const webhookSecret = env.OPENAI_WEBHOOK_SECRET?.trim();
  const apiKey = env.OPENAI_API_KEY?.trim();
  const agentName = env.VOICE_AGENT_NAME?.trim() || DEFAULT_AGENT_NAME;

  if (!webhookSecret) {
    throw new Error("openai_webhook_secret_missing");
  }

  if (!apiKey) {
    throw new Error("openai_api_key_missing");
  }

  const event = await verifyWebhook(rawBody, headers, webhookSecret, apiKey);

  if (!isIncomingCallEvent(event)) {
    return {
      status: "ignored",
      eventType: event.type,
      message: `Ignored OpenAI webhook event ${event.type}.`
    };
  }

  const acceptPayload = buildOpenAiSipAcceptPayload(env);
  const callId = event.data.call_id;
  let response: Response;
  try {
    response = await fetchImpl(`https://api.openai.com/v1/realtime/calls/${callId}/accept`, {
      method: "POST",
      headers: buildOpenAiHeaders(apiKey),
      body: JSON.stringify(acceptPayload),
      signal: AbortSignal.timeout(8_000)
    });
  } catch {
    throw new Error("openai_call_accept_network_failed");
  }

  if (!response.ok) {
    throw new Error(`openai_call_accept_failed:${response.status}`);
  }

  let sidebandStatus: "connected" | "failed" = "connected";
  let sidebandError: string | undefined;
  try {
    await connectOpenAiSidebandSession(callId, env, sidebandConnector);
  } catch (error) {
    sidebandStatus = "failed";
    sidebandError = error instanceof Error ? error.message : "openai_sideband_connect_failed";
  }

  return {
    status: "accepted",
    eventType: "realtime.call.incoming",
    callId,
    acceptedAt: new Date().toISOString(),
    agentName,
    sessionType: "realtime",
    model: acceptPayload.model,
    voice: acceptPayload.audio.output.voice,
    fromHeader: findSipHeader(event.data.sip_headers, "From"),
    toHeader: findSipHeader(event.data.sip_headers, "To"),
    sidebandWebSocketUrl: `wss://api.openai.com/v1/realtime?call_id=${callId}`,
    sidebandStatus,
    sidebandError
  };
}
