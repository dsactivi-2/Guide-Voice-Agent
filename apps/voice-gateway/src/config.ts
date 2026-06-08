import type { RuntimeSecretResolution } from "../../api/src/runtime-env.js";
import { envSchema } from "../../../packages/config/src/env.js";
import {
  telnyxProviderConfigSchema,
  voiceRuntimeConfigSchema
} from "../../../packages/domain/src/index.js";

const LIVE_RUNTIME_FIELDS = [
  "TELNYX_CONNECTION_ID",
  "TELNYX_OUTBOUND_VOICE_PROFILE_ID",
  "TELNYX_DEFAULT_CALLER_NUMBER"
] as const;

export function buildOpenAiWebhookEndpointUrl(input: Record<string, string | undefined> = process.env) {
  const baseUrl = input.VOICE_GATEWAY_PUBLIC_BASE_URL?.trim();
  if (!baseUrl) {
    return undefined;
  }

  return new URL("/webhooks/openai/realtime", baseUrl).toString();
}

export function buildTelnyxEventsWebhookUrl(input: Record<string, string | undefined> = process.env) {
  const baseUrl = input.API_PUBLIC_BASE_URL?.trim();
  if (!baseUrl) {
    return undefined;
  }

  return new URL("/calls/events/telnyx", baseUrl).toString();
}

export function buildOpenAiSipUri(input: Record<string, string | undefined> = process.env) {
  const projectId = input.OPENAI_PROJECT_ID?.trim();
  if (!projectId) {
    return undefined;
  }

  return `sip:${projectId}@sip.api.openai.com;transport=tls`;
}

export type PublicRoutingManifest = {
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

export function buildPublicRoutingManifest(
  input: Record<string, string | undefined> = process.env,
  providerConfigs: unknown[] = []
): PublicRoutingManifest {
  const telnyxRuntime = getLiveTelnyxRuntimeConfig(input, providerConfigs);
  const openAiSipUri = buildOpenAiSipUri(input);
  const openAiWebhookEventUrl = buildOpenAiWebhookEndpointUrl(input);
  const telnyxEventsWebhookUrl = buildTelnyxEventsWebhookUrl(input);
  const missing = [
    openAiSipUri ? null : "OPENAI_PROJECT_ID",
    openAiWebhookEventUrl ? null : "VOICE_GATEWAY_PUBLIC_BASE_URL",
    telnyxEventsWebhookUrl ? null : "API_PUBLIC_BASE_URL",
    telnyxRuntime.providerConfig?.connectionId ? null : "TELNYX_CONNECTION_ID",
    telnyxRuntime.providerConfig?.outboundVoiceProfileId ? null : "TELNYX_OUTBOUND_VOICE_PROFILE_ID",
    telnyxRuntime.providerConfig?.defaultFromNumber ? null : "TELNYX_DEFAULT_CALLER_NUMBER",
    input.OPENAI_WEBHOOK_SECRET?.trim() ? null : "OPENAI_WEBHOOK_SECRET"
  ].filter((item): item is string => Boolean(item));

  return {
    overall: missing.length === 0 ? "ready" : "partial",
    openAi: {
      projectId: input.OPENAI_PROJECT_ID?.trim() ?? null,
      sipUri: openAiSipUri ?? null,
      webhookEventUrl: openAiWebhookEventUrl ?? null,
      webhookSecretConfigured: Boolean(input.OPENAI_WEBHOOK_SECRET?.trim())
    },
    telnyx: {
      eventsWebhookUrl: telnyxEventsWebhookUrl ?? null,
      connectionId: telnyxRuntime.providerConfig?.connectionId ?? null,
      outboundVoiceProfileId: telnyxRuntime.providerConfig?.outboundVoiceProfileId ?? null,
      defaultCallerNumber: telnyxRuntime.providerConfig?.defaultFromNumber ?? null
    },
    missing
  };
}

function getSavedTelnyxProviderConfig(providerConfigs: unknown[] = []) {
  return providerConfigs
    .map((item) => telnyxProviderConfigSchema.safeParse(item))
    .find((result) => result.success)?.data;
}

export function getLiveTelnyxRuntimeConfig(
  input: Record<string, string | undefined> = process.env,
  providerConfigs: unknown[] = []
) {
  const savedProviderConfig = getSavedTelnyxProviderConfig(providerConfigs);
  const effectiveRuntimeValues = {
    TELNYX_CONNECTION_ID: input.TELNYX_CONNECTION_ID ?? savedProviderConfig?.connectionId,
    TELNYX_OUTBOUND_VOICE_PROFILE_ID:
      input.TELNYX_OUTBOUND_VOICE_PROFILE_ID ?? savedProviderConfig?.outboundVoiceProfileId,
    TELNYX_DEFAULT_CALLER_NUMBER:
      input.TELNYX_DEFAULT_CALLER_NUMBER ?? savedProviderConfig?.defaultFromNumber
  };
  const missingRuntimeFields = LIVE_RUNTIME_FIELDS.filter((key) => {
    const value = effectiveRuntimeValues[key];
    return typeof value !== "string" || value.trim().length === 0;
  });

  const liveRuntimeReady = missingRuntimeFields.length === 0;

  if (!liveRuntimeReady) {
    return {
      liveRuntimeReady,
      missingRuntimeFields,
      providerConfig: null,
      testTargetNumber1: input.TEST_TARGET_NUMBER_1 ?? null,
      testTargetNumber2: input.TEST_TARGET_NUMBER_2 ?? null
    };
  }

  return {
    liveRuntimeReady,
    missingRuntimeFields,
    providerConfig: telnyxProviderConfigSchema.parse({
      provider: "telnyx",
      connectionId: effectiveRuntimeValues.TELNYX_CONNECTION_ID,
      outboundVoiceProfileId: effectiveRuntimeValues.TELNYX_OUTBOUND_VOICE_PROFILE_ID,
      defaultFromNumber: effectiveRuntimeValues.TELNYX_DEFAULT_CALLER_NUMBER,
      dailySpendLimit: Number(input.TELNYX_DAILY_SPEND_LIMIT ?? String(savedProviderConfig?.dailySpendLimit ?? 20)),
      concurrentCallLimit: Number(
        input.TELNYX_CONCURRENT_CALL_LIMIT ?? String(savedProviderConfig?.concurrentCallLimit ?? 2)
      )
    }),
    testTargetNumber1: input.TEST_TARGET_NUMBER_1 ?? null,
    testTargetNumber2: input.TEST_TARGET_NUMBER_2 ?? null
  };
}

export function getProviderHealthSnapshot(
  input: Record<string, string | undefined> = process.env,
  providerConfigs: unknown[] = [],
  runtimeSecrets: RuntimeSecretResolution[] = []
) {
  const env = envSchema.safeParse(input);
  const parsed = env.success ? env.data : undefined;
  const telnyxRuntime = getLiveTelnyxRuntimeConfig(input, providerConfigs);
  const openAiSecret = runtimeSecrets.find((item) => item.name === "OPENAI_API_KEY");
  const telnyxSecret = runtimeSecrets.find((item) => item.name === "TELNYX_API_KEY");
  const openAiWebhookEndpointUrl = buildOpenAiWebhookEndpointUrl(input);
  const telnyxEventsWebhookUrl = buildTelnyxEventsWebhookUrl(input);
  const openAiSipUri = buildOpenAiSipUri(input);
  const openAiRuntime = buildDefaultVoiceRuntimeConfig(input);

  return {
    runtimeSecrets,
    publicRouting: {
      telnyxEventsWebhookUrl: telnyxEventsWebhookUrl ?? null,
      openAiWebhookEventUrl: openAiWebhookEndpointUrl ?? null,
      openAiSipUri: openAiSipUri ?? null
    },
    providers: [
      {
        provider: "telnyx",
        configured: telnyxSecret?.configured ?? Boolean(parsed?.TELNYX_API_KEY),
        requiredSecrets: ["TELNYX_API_KEY"],
        liveRuntimeReady: telnyxRuntime.liveRuntimeReady,
        missingRuntimeFields: telnyxRuntime.missingRuntimeFields,
        runtimeConfig: telnyxRuntime.providerConfig
          ? {
              connectionId: telnyxRuntime.providerConfig.connectionId,
              outboundVoiceProfileId: telnyxRuntime.providerConfig.outboundVoiceProfileId,
              defaultFromNumber: telnyxRuntime.providerConfig.defaultFromNumber,
              dailySpendLimit: telnyxRuntime.providerConfig.dailySpendLimit,
              concurrentCallLimit: telnyxRuntime.providerConfig.concurrentCallLimit
            }
          : null,
        testTargetNumber1: telnyxRuntime.testTargetNumber1,
        testTargetNumber2: telnyxRuntime.testTargetNumber2
      },
      {
        provider: "openai",
        configured: openAiSecret?.configured ?? Boolean(parsed?.OPENAI_API_KEY),
        requiredSecrets: ["OPENAI_API_KEY"],
        webhookEndpointUrl: openAiWebhookEndpointUrl ?? null,
        runtimeConfig: {
          projectId: input.OPENAI_PROJECT_ID?.trim() ?? null,
          model: openAiRuntime.model,
          voice: openAiRuntime.voice,
          language: openAiRuntime.language,
          agentName: input.VOICE_AGENT_NAME?.trim() || "Closer DE",
          hasExplicitInstructions: Boolean(input.VOICE_AGENT_INSTRUCTIONS?.trim()),
          hasExplicitInitialResponse: Boolean(input.VOICE_INITIAL_RESPONSE?.trim())
        }
      }
    ]
  };
}

export function buildDefaultVoiceRuntimeConfig(
  input: Record<string, string | undefined> = process.env
) {
  return voiceRuntimeConfigSchema.parse({
    provider: "openai",
    model: input.VOICE_RUNTIME_MODEL?.trim() || "gpt-realtime",
    voice: input.VOICE_RUNTIME_VOICE?.trim() || "alloy",
    transport: "sip",
    language: input.VOICE_RUNTIME_LANGUAGE?.trim() || "de",
    promptVersion: "v1",
    toolNames: ["save_call_outcome", "schedule_callback", "mark_dnc"]
  });
}
