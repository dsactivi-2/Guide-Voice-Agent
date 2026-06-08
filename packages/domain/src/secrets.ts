import { z } from "zod";

export const secretNameSchema = z.enum([
  "OPENAI_API_KEY",
  "OPENAI_WEBHOOK_SECRET",
  "TELNYX_API_KEY",
  "TELNYX_PUBLIC_KEY",
  "WEBHOOK_SHARED_SECRET"
]);

export const secretScopeSchema = z.enum(["platform", "project"]);
export const secretStatusSchema = z.enum(["valid", "missing", "invalid", "expiring", "rotated"]);

export const secretDescriptorSchema = z.object({
  name: secretNameSchema,
  scope: secretScopeSchema,
  status: secretStatusSchema
});

export const providerSecretWriteSchema = z.object({
  name: secretNameSchema,
  scope: secretScopeSchema,
  value: z.string().min(1)
});

export type ProviderSecretDescriptor = z.infer<typeof secretDescriptorSchema>;
export type ProviderSecretName = z.infer<typeof secretNameSchema>;
