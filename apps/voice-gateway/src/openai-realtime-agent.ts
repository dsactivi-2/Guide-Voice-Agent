import { RealtimeAgent } from "@openai/agents/realtime";
import { getLiveTelnyxRuntimeConfig } from "./config.js";
import {
  providerConfigSchema,
  secretDescriptorSchema,
  voiceRuntimeConfigSchema
} from "../../../packages/domain/src/index.js";

type BuildRealtimeAgentInput = {
  agentName: string;
  instructions: string;
  runtimeConfig: unknown;
};

type BuildRealtimeSessionInput = BuildRealtimeAgentInput & {
  projectId: string;
  providerConfigs: unknown[];
  secretDescriptors: unknown[];
  workflowIds: string[];
};

export function buildRealtimeAgentDefinition(input: BuildRealtimeAgentInput) {
  const runtime = voiceRuntimeConfigSchema.parse(input.runtimeConfig);
  const agent = new RealtimeAgent({
    name: input.agentName,
    instructions: input.instructions,
    voice: runtime.voice
  });

  return {
    agent,
    runtime
  };
}

export function buildRealtimeSessionBlueprint(
  input: BuildRealtimeSessionInput,
  env: Record<string, string | undefined> = process.env
) {
  const runtimeDefinition = buildRealtimeAgentDefinition(input);
  const providerConfigs = input.providerConfigs.map((item) => providerConfigSchema.parse(item));
  const secretDescriptors = input.secretDescriptors.map((item) => secretDescriptorSchema.parse(item));
  const runtimeTelnyx = getLiveTelnyxRuntimeConfig(env, providerConfigs);
  const telnyxConfig =
    runtimeTelnyx.providerConfig ?? providerConfigs.find((item) => item.provider === "telnyx");

  if (!telnyxConfig) {
    throw new Error("telnyx_provider_config_missing");
  }

  const hasOpenAiKey = secretDescriptors.some(
    (item) => item.name === "OPENAI_API_KEY" && item.status === "valid"
  ) || Boolean(env.OPENAI_API_KEY?.trim());
  const hasTelnyxKey = secretDescriptors.some(
    (item) => item.name === "TELNYX_API_KEY" && item.status === "valid"
  ) || Boolean(env.TELNYX_API_KEY?.trim());

  if (!hasOpenAiKey || !hasTelnyxKey) {
    throw new Error("required_provider_secrets_missing");
  }

  return {
    ...runtimeDefinition,
    session: {
      projectId: input.projectId,
      provider: "telnyx" as const,
      connectionId: telnyxConfig.connectionId,
      outboundVoiceProfileId: telnyxConfig.outboundVoiceProfileId,
      fromNumber: telnyxConfig.defaultFromNumber,
      model: runtimeDefinition.runtime.model,
      voice: runtimeDefinition.runtime.voice,
      language: runtimeDefinition.runtime.language,
      transport: runtimeDefinition.runtime.transport,
      workflowIds: input.workflowIds,
      requiredSecrets: ["OPENAI_API_KEY", "TELNYX_API_KEY"] as const
    }
  };
}
