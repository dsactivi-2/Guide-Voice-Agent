import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_WEBHOOK_SECRET: z.string().min(1).optional(),
  VOICE_SALES_PROJECT_ID: z.string().min(1).optional(),
  OPENAI_PROJECT_ID: z.string().min(1).optional(),
  API_PUBLIC_BASE_URL: z.url().optional(),
  VOICE_GATEWAY_PUBLIC_BASE_URL: z.url().optional(),
  TELNYX_API_KEY: z.string().min(1),
  TELNYX_PUBLIC_KEY: z.string().min(1).optional(),
  WEBHOOK_SHARED_SECRET: z.string().min(1).optional(),
  TELNYX_CONNECTION_ID: z.string().min(1).optional(),
  TELNYX_OUTBOUND_VOICE_PROFILE_ID: z.string().min(1).optional(),
  TELNYX_DEFAULT_CALLER_NUMBER: z.string().min(1).optional(),
  TELNYX_DAILY_SPEND_LIMIT: z.coerce.number().nonnegative().optional(),
  TELNYX_CONCURRENT_CALL_LIMIT: z.coerce.number().int().positive().optional(),
  TEST_TARGET_NUMBER_1: z.string().min(1).optional(),
  TEST_TARGET_NUMBER_2: z.string().min(1).optional(),
  VOICE_RUNTIME_MODEL: z.string().min(1).optional(),
  VOICE_RUNTIME_VOICE: z.string().min(1).optional(),
  VOICE_RUNTIME_LANGUAGE: z.string().min(1).optional(),
  VOICE_AGENT_NAME: z.string().min(1).optional(),
  VOICE_AGENT_INSTRUCTIONS: z.string().min(1).optional(),
  VOICE_INITIAL_RESPONSE: z.string().min(1).optional(),
  CALL_RUNTIME_DRIVER: z.enum(["memory", "bullmq"]).default("memory"),
  SETTINGS_STORE_DRIVER: z.enum(["memory", "prisma"]).default("memory"),
  PORT_API: z.coerce.number().int().positive().default(3001),
  PORT_VOICE_GATEWAY: z.coerce.number().int().positive().default(3002),
  PORT_WEB: z.coerce.number().int().positive().default(3000)
});

export function parseEnv(input: Record<string, string | undefined>) {
  return envSchema.parse(input);
}
