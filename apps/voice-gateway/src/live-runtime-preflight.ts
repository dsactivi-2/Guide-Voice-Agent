import { getTelnyxApiKeyMessage } from "./telnyx-key.js";

export type LiveRuntimePreflightLevel = "PASS" | "WARN" | "FAIL";

export type LiveRuntimePreflightCheck = {
  id: string;
  level: LiveRuntimePreflightLevel;
  message: string;
};

export type LiveRuntimePreflightReport = {
  startedAt: string;
  finishedAt: string;
  overall: LiveRuntimePreflightLevel;
  checks: LiveRuntimePreflightCheck[];
};

function hasValue(value: string | undefined) {
  return Boolean(value && value.trim());
}

function overallLevel(checks: LiveRuntimePreflightCheck[]): LiveRuntimePreflightLevel {
  if (checks.some((item) => item.level === "FAIL")) {
    return "FAIL";
  }

  if (checks.some((item) => item.level === "WARN")) {
    return "WARN";
  }

  return "PASS";
}

export function runLiveRuntimePreflight(
  env: Record<string, string | undefined> = process.env
): LiveRuntimePreflightReport {
  const startedAt = new Date().toISOString();
  const telnyxApiKey = getTelnyxApiKeyMessage(env.TELNYX_API_KEY);
  const checks: LiveRuntimePreflightCheck[] = [
    {
      id: "openai.api-key",
      level: hasValue(env.OPENAI_API_KEY) ? "PASS" : "FAIL",
      message: hasValue(env.OPENAI_API_KEY)
        ? "OPENAI_API_KEY is configured."
        : "OPENAI_API_KEY is missing."
    },
    {
      id: "openai.webhook-secret",
      level: hasValue(env.OPENAI_WEBHOOK_SECRET) ? "PASS" : "FAIL",
      message: hasValue(env.OPENAI_WEBHOOK_SECRET)
        ? "OPENAI_WEBHOOK_SECRET is configured."
        : "OPENAI_WEBHOOK_SECRET is missing."
    },
    {
      id: "voice-sales.project-id",
      level: hasValue(env.VOICE_SALES_PROJECT_ID) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_SALES_PROJECT_ID)
        ? "VOICE_SALES_PROJECT_ID is configured."
        : "VOICE_SALES_PROJECT_ID is missing. Unmatched Telnyx runtime events cannot be assigned to an internal project without an explicit fallback."
    },
    {
      id: "openai.project-id",
      level: hasValue(env.OPENAI_PROJECT_ID) ? "PASS" : "WARN",
      message: hasValue(env.OPENAI_PROJECT_ID)
        ? "OPENAI_PROJECT_ID is configured."
        : "OPENAI_PROJECT_ID is missing. SIP endpoint generation is not fully pinned."
    },
    {
      id: "openai.runtime-model",
      level: hasValue(env.VOICE_RUNTIME_MODEL) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_RUNTIME_MODEL)
        ? "VOICE_RUNTIME_MODEL is configured."
        : "VOICE_RUNTIME_MODEL is missing. The SIP accept path will fall back to the default realtime model."
    },
    {
      id: "openai.runtime-voice",
      level: hasValue(env.VOICE_RUNTIME_VOICE) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_RUNTIME_VOICE)
        ? "VOICE_RUNTIME_VOICE is configured."
        : "VOICE_RUNTIME_VOICE is missing. The SIP accept path will fall back to the default voice."
    },
    {
      id: "openai.runtime-language",
      level: hasValue(env.VOICE_RUNTIME_LANGUAGE) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_RUNTIME_LANGUAGE)
        ? "VOICE_RUNTIME_LANGUAGE is configured."
        : "VOICE_RUNTIME_LANGUAGE is missing. The SIP accept path will fall back to the default language."
    },
    {
      id: "openai.agent-name",
      level: hasValue(env.VOICE_AGENT_NAME) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_AGENT_NAME)
        ? "VOICE_AGENT_NAME is configured."
        : "VOICE_AGENT_NAME is missing. Incoming SIP calls will use the default agent name."
    },
    {
      id: "openai.agent-instructions",
      level: hasValue(env.VOICE_AGENT_INSTRUCTIONS) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_AGENT_INSTRUCTIONS)
        ? "VOICE_AGENT_INSTRUCTIONS is configured."
        : "VOICE_AGENT_INSTRUCTIONS is missing. Incoming SIP calls will use the default agent instructions."
    },
    {
      id: "openai.sideband-initial-response",
      level: hasValue(env.VOICE_INITIAL_RESPONSE) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_INITIAL_RESPONSE)
        ? "VOICE_INITIAL_RESPONSE is configured."
        : "VOICE_INITIAL_RESPONSE is missing. The sideband session will use the default greeting."
    },
    {
      id: "openai.webhook-event-url",
      level: hasValue(env.VOICE_GATEWAY_PUBLIC_BASE_URL) ? "PASS" : "WARN",
      message: hasValue(env.VOICE_GATEWAY_PUBLIC_BASE_URL)
        ? "VOICE_GATEWAY_PUBLIC_BASE_URL is configured."
        : "VOICE_GATEWAY_PUBLIC_BASE_URL is missing. OpenAI SIP webhooks must rely on an externally configured gateway URL."
    },
    {
      id: "api.public-base-url",
      level: hasValue(env.API_PUBLIC_BASE_URL) ? "PASS" : "WARN",
      message: hasValue(env.API_PUBLIC_BASE_URL)
        ? "API_PUBLIC_BASE_URL is configured."
        : "API_PUBLIC_BASE_URL is missing. Live calls will rely on connection-level Telnyx webhook routing."
    },
    {
      id: "telnyx.api-key",
      level: telnyxApiKey.level === "valid" ? "PASS" : "FAIL",
      message: telnyxApiKey.message
    },
    {
      id: "telnyx.public-key",
      level: hasValue(env.TELNYX_PUBLIC_KEY) ? "PASS" : "FAIL",
      message: hasValue(env.TELNYX_PUBLIC_KEY)
        ? "TELNYX_PUBLIC_KEY is configured."
        : "TELNYX_PUBLIC_KEY is missing."
    },
    {
      id: "telnyx.connection-id",
      level: hasValue(env.TELNYX_CONNECTION_ID) ? "PASS" : "FAIL",
      message: hasValue(env.TELNYX_CONNECTION_ID)
        ? "TELNYX_CONNECTION_ID is configured."
        : "TELNYX_CONNECTION_ID is missing."
    },
    {
      id: "telnyx.outbound-voice-profile-id",
      level: hasValue(env.TELNYX_OUTBOUND_VOICE_PROFILE_ID) ? "PASS" : "FAIL",
      message: hasValue(env.TELNYX_OUTBOUND_VOICE_PROFILE_ID)
        ? "TELNYX_OUTBOUND_VOICE_PROFILE_ID is configured."
        : "TELNYX_OUTBOUND_VOICE_PROFILE_ID is missing."
    },
    {
      id: "telnyx.default-caller-number",
      level: hasValue(env.TELNYX_DEFAULT_CALLER_NUMBER) ? "PASS" : "FAIL",
      message: hasValue(env.TELNYX_DEFAULT_CALLER_NUMBER)
        ? "TELNYX_DEFAULT_CALLER_NUMBER is configured."
        : "TELNYX_DEFAULT_CALLER_NUMBER is missing."
    }
  ];

  const finishedAt = new Date().toISOString();
  return {
    startedAt,
    finishedAt,
    overall: overallLevel(checks),
    checks
  };
}
