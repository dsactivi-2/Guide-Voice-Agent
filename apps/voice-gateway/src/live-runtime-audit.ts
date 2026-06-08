import { getProviderHealthSnapshot } from "./config.js";
import type { RuntimeSecretResolution } from "../../api/src/runtime-env.js";
import { validateOpenAiRealtimeRuntime } from "./openai-runtime.js";
import { buildOpenAiSipAcceptPayload } from "./openai-sip-webhook.js";
import { getTelnyxApiKeyMessage } from "./telnyx-key.js";
import { validateTelnyxRuntime } from "./telnyx-runtime.js";

type FetchLike = typeof fetch;

export type LiveRuntimeAuditLevel = "PASS" | "WARN" | "FAIL" | "PASS_WITH_GAPS";

export type LiveRuntimeAuditCheck = {
  id: string;
  level: LiveRuntimeAuditLevel;
  message: string;
  details?: Record<string, unknown>;
};

export type LiveRuntimeAuditReport = {
  startedAt: string;
  finishedAt: string;
  overall: LiveRuntimeAuditLevel;
  checks: LiveRuntimeAuditCheck[];
};

function overallLevel(checks: LiveRuntimeAuditCheck[]): LiveRuntimeAuditLevel {
  if (checks.some((item) => item.level === "FAIL")) {
    return "FAIL";
  }

  if (checks.some((item) => item.level === "WARN")) {
    return "WARN";
  }

  if (checks.some((item) => item.level === "PASS_WITH_GAPS")) {
    return "PASS_WITH_GAPS";
  }

  return "PASS";
}

export async function runLiveRuntimeAudit(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchLike = fetch,
  providerConfigs: unknown[] = [],
  runtimeSecrets: RuntimeSecretResolution[] = []
): Promise<LiveRuntimeAuditReport> {
  const startedAt = new Date().toISOString();
  const checks: LiveRuntimeAuditCheck[] = [];
  const snapshot = getProviderHealthSnapshot(env, providerConfigs, runtimeSecrets);
  const telnyxSnapshot = snapshot.providers.find((item) => item.provider === "telnyx");
  const openAiSnapshot = snapshot.providers.find((item) => item.provider === "openai");
  const findRuntimeSecret = (name: RuntimeSecretResolution["name"]) =>
    runtimeSecrets.find((item) => item.name === name);
  const openAiKeySecret = findRuntimeSecret("OPENAI_API_KEY");
  const telnyxApiKeySecret = findRuntimeSecret("TELNYX_API_KEY");
  const telnyxPublicKeySecret = findRuntimeSecret("TELNYX_PUBLIC_KEY");
  const openAiWebhookSecret = findRuntimeSecret("OPENAI_WEBHOOK_SECRET");
  const telnyxApiKey = getTelnyxApiKeyMessage(env.TELNYX_API_KEY);
  const hasTelnyxPublicKey = Boolean(env.TELNYX_PUBLIC_KEY?.trim());
  const hasOpenAiWebhookSecret = Boolean(env.OPENAI_WEBHOOK_SECRET?.trim());

  checks.push({
    id: "control-plane.openai-key",
    level: openAiSnapshot?.configured ? "PASS" : "FAIL",
    message:
      openAiKeySecret?.message ??
      (openAiSnapshot?.configured ? "OPENAI_API_KEY is configured." : "OPENAI_API_KEY is missing.")
  });

  checks.push({
    id: "control-plane.telnyx-key",
    level:
      telnyxApiKeySecret?.source === "stored_reference_unresolved"
        ? "FAIL"
        : telnyxApiKey.level === "valid"
          ? "PASS"
          : "FAIL",
    message: telnyxApiKeySecret?.message ?? telnyxApiKey.message
  });

  checks.push({
    id: "control-plane.telnyx-public-key",
    level:
      telnyxPublicKeySecret
        ? telnyxPublicKeySecret.configured && telnyxPublicKeySecret.resolved
          ? "PASS"
          : "FAIL"
        : hasTelnyxPublicKey
          ? "PASS"
          : "FAIL",
    message:
      telnyxPublicKeySecret?.message ??
      (hasTelnyxPublicKey ? "TELNYX_PUBLIC_KEY is configured." : "TELNYX_PUBLIC_KEY is missing.")
  });

  checks.push({
    id: "openai.webhook-secret",
    level:
      openAiWebhookSecret
        ? openAiWebhookSecret.configured && openAiWebhookSecret.resolved
          ? "PASS"
          : "FAIL"
        : hasOpenAiWebhookSecret
          ? "PASS"
          : "FAIL",
    message:
      openAiWebhookSecret?.message ??
      (hasOpenAiWebhookSecret
        ? "OPENAI_WEBHOOK_SECRET is configured."
        : "OPENAI_WEBHOOK_SECRET is missing.")
  });

  checks.push({
    id: "openai.project-id",
    level: env.OPENAI_PROJECT_ID ? "PASS" : "PASS_WITH_GAPS",
    message: env.OPENAI_PROJECT_ID
      ? "OPENAI_PROJECT_ID is configured."
      : "OPENAI_PROJECT_ID is missing. SIP endpoint generation is not fully pinned."
  });

  const missingExplicitRuntimeDefaults = [
    env.VOICE_RUNTIME_MODEL?.trim() ? null : "VOICE_RUNTIME_MODEL",
    env.VOICE_RUNTIME_VOICE?.trim() ? null : "VOICE_RUNTIME_VOICE",
    env.VOICE_RUNTIME_LANGUAGE?.trim() ? null : "VOICE_RUNTIME_LANGUAGE",
    env.VOICE_AGENT_NAME?.trim() ? null : "VOICE_AGENT_NAME",
    env.VOICE_AGENT_INSTRUCTIONS?.trim() ? null : "VOICE_AGENT_INSTRUCTIONS",
    env.VOICE_INITIAL_RESPONSE?.trim() ? null : "VOICE_INITIAL_RESPONSE"
  ].filter((item): item is string => Boolean(item));

  checks.push({
    id: "openai.runtime-defaults",
    level: missingExplicitRuntimeDefaults.length === 0 ? "PASS" : "PASS_WITH_GAPS",
    message:
      missingExplicitRuntimeDefaults.length === 0
        ? "Explicit OpenAI voice runtime defaults are configured."
        : `Some OpenAI voice runtime defaults still rely on fallback values: ${missingExplicitRuntimeDefaults.join(", ")}`,
    details: {
      missingExplicitRuntimeDefaults
    }
  });

  checks.push({
    id: "openai.sip-uri",
    level: env.OPENAI_PROJECT_ID?.trim() ? "PASS" : "PASS_WITH_GAPS",
    message: env.OPENAI_PROJECT_ID?.trim()
      ? "OpenAI SIP URI can be derived from the configured project."
      : "OPENAI_PROJECT_ID is missing. The OpenAI SIP URI cannot be derived yet."
  });

  checks.push({
    id: "openai.webhook-event-url",
    level: env.VOICE_GATEWAY_PUBLIC_BASE_URL?.trim() ? "PASS" : "PASS_WITH_GAPS",
    message: env.VOICE_GATEWAY_PUBLIC_BASE_URL?.trim()
      ? "VOICE_GATEWAY_PUBLIC_BASE_URL is configured for the OpenAI SIP webhook endpoint."
      : "VOICE_GATEWAY_PUBLIC_BASE_URL is missing. OpenAI SIP webhooks must rely on an externally configured gateway URL."
  });

  checks.push({
    id: "telnyx.webhook-override-url",
    level: env.API_PUBLIC_BASE_URL?.trim() ? "PASS" : "PASS_WITH_GAPS",
    message: env.API_PUBLIC_BASE_URL?.trim()
      ? "API_PUBLIC_BASE_URL is configured for per-call Telnyx webhook overrides."
      : "API_PUBLIC_BASE_URL is missing. Live calls will rely on connection-level Telnyx webhook routing."
  });

  checks.push({
    id: "telnyx.runtime-env",
    level: telnyxSnapshot?.liveRuntimeReady ? "PASS" : "FAIL",
    message: telnyxSnapshot?.liveRuntimeReady
      ? "Telnyx runtime env fields are configured."
      : `Missing Telnyx runtime fields: ${(telnyxSnapshot?.missingRuntimeFields ?? []).join(", ")}`,
    details: {
      missingRuntimeFields: telnyxSnapshot?.missingRuntimeFields ?? []
    }
  });

  const telnyxValidation = await validateTelnyxRuntime(env, fetchImpl, providerConfigs);
  checks.push({
    id: "telnyx.provider-validation",
    level: telnyxValidation.status === "ready" ? "PASS" : "FAIL",
    message: telnyxValidation.message,
    details: {
      status: telnyxValidation.status,
      matchedConnection: telnyxValidation.matchedConnection,
      matchedOutboundVoiceProfile: telnyxValidation.matchedOutboundVoiceProfile,
      matchedCallerNumber: telnyxValidation.matchedCallerNumber,
      callerNumberSource: telnyxValidation.callerNumberSource,
      resourceCounts: telnyxValidation.resourceCounts
    }
  });

  if (telnyxSnapshot?.liveRuntimeReady) {
    const runtimeConfigCandidate = openAiSnapshot?.runtimeConfig;
    const openAiRuntimeConfig =
      runtimeConfigCandidate && typeof runtimeConfigCandidate === "object" ? runtimeConfigCandidate : null;
    const projectId = env.VOICE_SALES_PROJECT_ID?.trim() || "project_runtime_audit";
    const configuredAgentName = openAiRuntimeConfig?.agentName;
    const agentName =
      typeof configuredAgentName === "string" && configuredAgentName.trim().length > 0
        ? configuredAgentName
        : "Closer DE";
    const acceptPayload = buildOpenAiSipAcceptPayload(env);
    const openAiValidation = await validateOpenAiRealtimeRuntime(
      {
        projectId,
        agentName,
        instructions: acceptPayload.instructions,
        runtimeConfig: {
          provider: "openai",
          model: acceptPayload.model,
          voice: acceptPayload.audio.output.voice,
          transport: "sip",
          language:
            typeof openAiRuntimeConfig?.language === "string" && openAiRuntimeConfig.language.trim().length > 0
              ? openAiRuntimeConfig.language
              : "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs,
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: env.OPENAI_API_KEY ? "valid" : "missing"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: env.TELNYX_API_KEY ? "valid" : "missing"
          }
        ],
        workflowIds: []
      },
      env,
      fetchImpl
    );

    checks.push({
      id: "openai.realtime-validation",
      level: openAiValidation.status === "ready" ? "PASS" : "FAIL",
      message: openAiValidation.message,
      details: {
        status: openAiValidation.status,
        sessionType: openAiValidation.sessionType,
        clientSecretExpiresAt: openAiValidation.clientSecretExpiresAt,
        projectId,
        agentName
      }
    });
  } else {
    checks.push({
      id: "openai.realtime-validation",
      level: "FAIL",
      message: "Skipped OpenAI Realtime validation because the Telnyx runtime config is incomplete.",
      details: {
        missingRuntimeFields: telnyxSnapshot?.missingRuntimeFields ?? []
      }
    });
  }

  const acceptPayload = buildOpenAiSipAcceptPayload(env);
  checks.push({
    id: "openai.sip-accept-payload",
    level: "PASS",
    message: "OpenAI SIP accept payload can be built from current runtime defaults.",
    details: {
      agentName: env.VOICE_AGENT_NAME?.trim() || "Closer DE",
      model: acceptPayload.model,
      voice: acceptPayload.audio.output.voice,
      language: env.VOICE_RUNTIME_LANGUAGE?.trim() || "de",
      instructionsLength: acceptPayload.instructions.length,
      initialResponseConfigured: Boolean(env.VOICE_INITIAL_RESPONSE?.trim())
    }
  });

  const finishedAt = new Date().toISOString();
  return {
    startedAt,
    finishedAt,
    overall: overallLevel(checks),
    checks
  };
}
