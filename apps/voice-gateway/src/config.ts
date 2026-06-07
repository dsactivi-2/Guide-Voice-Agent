import { envSchema } from "../../../packages/config/src/env.js";
import { voiceRuntimeConfigSchema } from "../../../packages/domain/src/index.js";

export function getProviderHealthSnapshot(input: Record<string, string | undefined> = process.env) {
  const env = envSchema.safeParse(input);
  const parsed = env.success ? env.data : undefined;

  return {
    providers: [
      {
        provider: "telnyx",
        configured: Boolean(parsed?.TELNYX_API_KEY),
        requiredSecrets: ["TELNYX_API_KEY"]
      },
      {
        provider: "openai",
        configured: Boolean(parsed?.OPENAI_API_KEY),
        requiredSecrets: ["OPENAI_API_KEY"]
      }
    ]
  };
}

export function buildDefaultVoiceRuntimeConfig() {
  return voiceRuntimeConfigSchema.parse({
    provider: "openai",
    model: "gpt-realtime",
    voice: "alloy",
    transport: "sip",
    language: "de",
    promptVersion: "v1",
    toolNames: ["save_call_outcome", "schedule_callback", "mark_dnc"]
  });
}
