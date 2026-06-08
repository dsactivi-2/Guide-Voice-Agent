import { buildRealtimeSessionBlueprint } from "./openai-realtime-agent.js";

type FetchLike = typeof fetch;

export type OpenAiRuntimeValidationResult = {
  provider: "openai";
  status: "ready" | "missing_api_key" | "invalid_credentials" | "provider_error";
  message: string;
  checkedAt: string;
  sessionType?: string;
  clientSecretExpiresAt?: number;
};

type ValidateOpenAiRuntimeInput = {
  projectId: string;
  agentName: string;
  instructions: string;
  runtimeConfig: unknown;
  providerConfigs: unknown[];
  secretDescriptors: unknown[];
  workflowIds: string[];
};

function buildOpenAiHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "content-type": "application/json"
  };
}

function buildRealtimeClientSecretPayload(
  input: ValidateOpenAiRuntimeInput,
  env: Record<string, string | undefined> = process.env
) {
  const blueprint = buildRealtimeSessionBlueprint(input, env);

  return {
    blueprint,
    payload: {
      expires_after: {
        anchor: "created_at",
        seconds: 600
      },
      session: {
        type: "realtime",
        model: blueprint.runtime.model,
        instructions: input.instructions,
        output_modalities: ["audio"],
        audio: {
          output: {
            voice: blueprint.runtime.voice
          }
        }
      }
    }
  };
}

export async function validateOpenAiRealtimeRuntime(
  input: ValidateOpenAiRuntimeInput,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchLike = fetch
): Promise<OpenAiRuntimeValidationResult> {
  const checkedAt = new Date().toISOString();
  const apiKey = env.OPENAI_API_KEY?.trim();

  if (!apiKey) {
    return {
      provider: "openai",
      status: "missing_api_key",
      message: "OPENAI_API_KEY is missing.",
      checkedAt
    };
  }

  const request = buildRealtimeClientSecretPayload(input, env);
  let response: Response;
  try {
    response = await fetchImpl("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: buildOpenAiHeaders(apiKey),
      body: JSON.stringify(request.payload),
      signal: AbortSignal.timeout(8_000)
    });
  } catch {
    return {
      provider: "openai",
      status: "provider_error",
      message: "OpenAI runtime validation failed while reaching the Realtime API.",
      checkedAt
    };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.status === 401 || response.status === 403) {
    return {
      provider: "openai",
      status: "invalid_credentials",
      message: "OpenAI rejected the configured API key.",
      checkedAt
    };
  }

  if (!response.ok) {
    return {
      provider: "openai",
      status: "provider_error",
      message: "OpenAI runtime validation failed while creating a Realtime client secret.",
      checkedAt
    };
  }

  const parsed = body as {
    client_secret?: {
      expires_at?: number;
      value?: string;
    };
    type?: string;
  };

  return {
    provider: "openai",
    status: "ready",
    message: "OpenAI Realtime accepted the runtime session configuration.",
    checkedAt,
    sessionType: parsed.type,
    clientSecretExpiresAt: parsed.client_secret?.expires_at
  };
}

export function buildOpenAiRealtimeClientSecretRequest(
  input: ValidateOpenAiRuntimeInput,
  env: Record<string, string | undefined> = process.env
) {
  return buildRealtimeClientSecretPayload(input, env);
}
