import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type RuntimeProfileLintLevel = "PASS" | "WARN" | "FAIL";

export type RuntimeProfileLintCheck = {
  id: string;
  level: RuntimeProfileLintLevel;
  message: string;
};

export type RuntimeProfileLintReport = {
  overall: RuntimeProfileLintLevel;
  checks: RuntimeProfileLintCheck[];
};

export type RuntimeProfileLintFileReport = RuntimeProfileLintReport & {
  profile: string;
  sharedEnvFile: string;
  profileEnvFile: string;
};

const DEFAULT_RUNTIME_PROFILE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

const REQUIRED_SECRET_KEYS = [
  "OPENAI_API_KEY",
  "OPENAI_WEBHOOK_SECRET",
  "TELNYX_API_KEY",
  "TELNYX_PUBLIC_KEY"
] as const;

const REQUIRED_ENV_KEYS = [
  "TELNYX_CONNECTION_ID",
  "TELNYX_OUTBOUND_VOICE_PROFILE_ID",
  "TELNYX_DEFAULT_CALLER_NUMBER"
] as const;

const WARN_ENV_KEYS = [
  "VOICE_SALES_PROJECT_ID",
  "OPENAI_PROJECT_ID",
  "API_PUBLIC_BASE_URL",
  "VOICE_GATEWAY_PUBLIC_BASE_URL",
  "TEST_TARGET_NUMBER_1",
  "VOICE_RUNTIME_MODEL",
  "VOICE_RUNTIME_VOICE",
  "VOICE_RUNTIME_LANGUAGE",
  "VOICE_AGENT_NAME",
  "VOICE_AGENT_INSTRUCTIONS",
  "VOICE_INITIAL_RESPONSE"
] as const;

function isPlaceholder(value: string | undefined) {
  if (!value) {
    return true;
  }

  const normalized = value.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized === "replace-me" ||
    normalized === "proj_replace_me" ||
    normalized === "changeme"
  );
}

function isSecretReference(value: string | undefined) {
  return Boolean(value && value.trim().startsWith("op://"));
}

function overallLevel(checks: RuntimeProfileLintCheck[]): RuntimeProfileLintLevel {
  if (checks.some((item) => item.level === "FAIL")) {
    return "FAIL";
  }

  if (checks.some((item) => item.level === "WARN")) {
    return "WARN";
  }

  return "PASS";
}

function getEffectiveValue(input: {
  sharedEnv: Record<string, string | undefined>;
  profileEnv: Record<string, string | undefined>;
}, key: string) {
  return input.profileEnv[key] ?? input.sharedEnv[key];
}

export function parseEnvFile(filePath: string) {
  const parsed: Record<string, string | undefined> = {};
  const content = readFileSync(filePath, "utf8");

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf("=");
    if (separator < 0) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    parsed[key] = value;
  }

  return parsed;
}

export function resolveRuntimeProfileEnvFile(profile: string) {
  return profile === "default" ? ".env.1password" : `.env.1password.${profile}`;
}

export function resolveRuntimeProfilePath(filePath: string) {
  return isAbsolute(filePath) ? filePath : resolve(DEFAULT_RUNTIME_PROFILE_ROOT, filePath);
}

export function lintRuntimeProfileDefinition(input: {
  sharedEnv: Record<string, string | undefined>;
  profileEnv: Record<string, string | undefined>;
}) {
  const checks: RuntimeProfileLintCheck[] = [];

  for (const key of REQUIRED_SECRET_KEYS) {
    const value = input.profileEnv[key];
    checks.push({
      id: `profile.secret.${key}`,
      level: isSecretReference(value) ? "PASS" : "FAIL",
      message: isSecretReference(value)
        ? `${key} is mapped via 1Password reference.`
        : `${key} is missing from the profile or is not an op:// reference.`
    });
  }

  for (const key of REQUIRED_ENV_KEYS) {
    const value = getEffectiveValue(input, key);
    checks.push({
      id: `env.runtime.${key}`,
      level: isPlaceholder(value) ? "FAIL" : "PASS",
      message: isPlaceholder(value)
        ? `${key} is missing or still set to a placeholder in .env or the profile file.`
        : `${key} is configured for the effective runtime.`
    });
  }

  for (const key of WARN_ENV_KEYS) {
    const value = getEffectiveValue(input, key);
    checks.push({
      id: `env.optional.${key}`,
      level: isPlaceholder(value) ? "WARN" : "PASS",
      message: isPlaceholder(value)
        ? `${key} is not set in .env or the profile file. This is recommended but not strictly required.`
        : `${key} is configured for the effective runtime.`
    });
  }

  return {
    overall: overallLevel(checks),
    checks
  } satisfies RuntimeProfileLintReport;
}

export function lintRuntimeProfileFiles(input: {
  profile: string;
  sharedEnvFile?: string;
  profileEnvFile?: string;
}) {
  const sharedEnvFile = resolveRuntimeProfilePath(input.sharedEnvFile ?? ".env");
  const profileEnvFile = resolveRuntimeProfilePath(
    input.profileEnvFile ?? resolveRuntimeProfileEnvFile(input.profile)
  );

  if (!existsSync(sharedEnvFile)) {
    return {
      profile: input.profile,
      sharedEnvFile,
      profileEnvFile,
      overall: "FAIL",
      checks: [
        {
          id: "profile.file.shared-env",
          level: "FAIL",
          message: `missing_env_file:${sharedEnvFile}`
        }
      ]
    } satisfies RuntimeProfileLintFileReport;
  }

  if (!existsSync(profileEnvFile)) {
    return {
      profile: input.profile,
      sharedEnvFile,
      profileEnvFile,
      overall: "FAIL",
      checks: [
        {
          id: "profile.file.profile-env",
          level: "FAIL",
          message: `missing_profile_env_file:${profileEnvFile}`
        }
      ]
    } satisfies RuntimeProfileLintFileReport;
  }

  return {
    profile: input.profile,
    sharedEnvFile,
    profileEnvFile,
    ...lintRuntimeProfileDefinition({
      sharedEnv: parseEnvFile(sharedEnvFile),
      profileEnv: parseEnvFile(profileEnvFile)
    })
  } satisfies RuntimeProfileLintFileReport;
}
