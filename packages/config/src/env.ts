import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  OPENAI_API_KEY: z.string().min(1),
  TELNYX_API_KEY: z.string().min(1),
  SETTINGS_STORE_DRIVER: z.enum(["memory", "prisma"]).default("memory"),
  PORT_API: z.coerce.number().int().positive().default(3001),
  PORT_VOICE_GATEWAY: z.coerce.number().int().positive().default(3002),
  PORT_WEB: z.coerce.number().int().positive().default(3000)
});

export function parseEnv(input: Record<string, string | undefined>) {
  return envSchema.parse(input);
}
