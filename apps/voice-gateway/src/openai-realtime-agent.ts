import { RealtimeAgent } from "@openai/agents/realtime";
import { voiceRuntimeConfigSchema } from "../../../packages/domain/src/index.js";

type BuildRealtimeAgentInput = {
  agentName: string;
  instructions: string;
  runtimeConfig: unknown;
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
