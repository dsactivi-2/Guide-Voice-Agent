import { z } from "zod";

export const supportedProviderSchema = z.enum(["telnyx", "openai"]);

export const telnyxProviderConfigSchema = z.object({
  provider: z.literal("telnyx"),
  connectionId: z.string().min(1),
  outboundVoiceProfileId: z.string().min(1),
  defaultFromNumber: z.string().min(1),
  dailySpendLimit: z.number().nonnegative(),
  concurrentCallLimit: z.number().int().positive()
});

export const voiceRuntimeConfigSchema = z.object({
  provider: z.literal("openai"),
  model: z.string().min(1),
  voice: z.string().min(1),
  transport: z.enum(["sip", "websocket"]),
  language: z.literal("de"),
  promptVersion: z.string().min(1),
  toolNames: z.array(z.string().min(1)).min(1)
});

export const providerConfigSchema = z.discriminatedUnion("provider", [
  telnyxProviderConfigSchema,
  voiceRuntimeConfigSchema
]);

export type ProviderConfig = z.infer<typeof providerConfigSchema>;
