import { z } from "zod";

const optionalUrlSchema = z.union([z.literal(""), z.url()]);

export const runtimeSettingsSchema = z.object({
  defaultProjectId: z.string().trim().default(""),
  openAiProjectId: z.string().trim().default(""),
  apiPublicBaseUrl: optionalUrlSchema.default(""),
  voiceGatewayPublicBaseUrl: optionalUrlSchema.default(""),
  testTargetNumber1: z.string().trim().default(""),
  testTargetNumber2: z.string().trim().default(""),
  voiceRuntimeModel: z.string().trim().default(""),
  voiceRuntimeVoice: z.string().trim().default(""),
  voiceRuntimeLanguage: z.string().trim().default(""),
  voiceAgentName: z.string().trim().default(""),
  voiceAgentInstructions: z.string().trim().default(""),
  voiceInitialResponse: z.string().trim().default("")
});

export type RuntimeSettings = z.infer<typeof runtimeSettingsSchema>;
