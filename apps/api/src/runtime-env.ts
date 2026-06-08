import {
  secretDescriptorSchema,
  type ProviderSecretDescriptor,
  type ProviderSecretName
} from "../../../packages/domain/src/index.js";
import {
  isOnePasswordSecretReference,
  resolveOnePasswordSecretReference,
  type RuntimeSecretResolver
} from "./secret-resolver.js";
import type { SettingsStore } from "./store/settings-store.js";

const RUNTIME_SECRET_NAMES = [
  "OPENAI_API_KEY",
  "OPENAI_WEBHOOK_SECRET",
  "TELNYX_API_KEY",
  "TELNYX_PUBLIC_KEY",
  "WEBHOOK_SHARED_SECRET"
] as const satisfies ProviderSecretName[];

const RUNTIME_SETTINGS_ENV_MAP = {
  defaultProjectId: "VOICE_SALES_PROJECT_ID",
  openAiProjectId: "OPENAI_PROJECT_ID",
  apiPublicBaseUrl: "API_PUBLIC_BASE_URL",
  voiceGatewayPublicBaseUrl: "VOICE_GATEWAY_PUBLIC_BASE_URL",
  testTargetNumber1: "TEST_TARGET_NUMBER_1",
  testTargetNumber2: "TEST_TARGET_NUMBER_2",
  voiceRuntimeModel: "VOICE_RUNTIME_MODEL",
  voiceRuntimeVoice: "VOICE_RUNTIME_VOICE",
  voiceRuntimeLanguage: "VOICE_RUNTIME_LANGUAGE",
  voiceAgentName: "VOICE_AGENT_NAME",
  voiceAgentInstructions: "VOICE_AGENT_INSTRUCTIONS",
  voiceInitialResponse: "VOICE_INITIAL_RESPONSE"
} as const;

function hasValue(value: string | undefined) {
  return typeof value === "string" && value.trim().length > 0;
}

export type RuntimeSecretResolution = {
  name: ProviderSecretName;
  source:
    | "env"
    | "stored_value"
    | "stored_reference_resolved"
    | "stored_reference_unresolved"
    | "missing";
  configured: boolean;
  resolved: boolean;
  reference?: string;
  message: string;
};

function mapRuntimeSecretResolutionToStatus(
  resolution: RuntimeSecretResolution
): ProviderSecretDescriptor["status"] {
  if (!resolution.configured) {
    return "missing";
  }

  if (!resolution.resolved) {
    return "invalid";
  }

  return "valid";
}

export function buildEffectiveSecretDescriptors(
  runtimeSecrets: RuntimeSecretResolution[],
  descriptors: ProviderSecretDescriptor[] = []
) {
  const merged = new Map<string, ProviderSecretDescriptor>();

  for (const descriptor of descriptors) {
    merged.set(
      `${descriptor.name}:${descriptor.scope}`,
      secretDescriptorSchema.parse(descriptor)
    );
  }

  for (const runtimeSecret of runtimeSecrets) {
    const existingDescriptor = merged.get(`${runtimeSecret.name}:platform`);
    if (runtimeSecret.source === "missing" && existingDescriptor) {
      continue;
    }

    merged.set(
      `${runtimeSecret.name}:platform`,
      secretDescriptorSchema.parse({
        name: runtimeSecret.name,
        scope: "platform",
        status: mapRuntimeSecretResolutionToStatus(runtimeSecret)
      })
    );
  }

  return [...merged.values()];
}

export async function resolveEffectiveRuntimeState(
  env: Record<string, string | undefined>,
  settingsStore: SettingsStore,
  options: {
    resolveSecretReference?: RuntimeSecretResolver;
  } = {}
) {
  const merged = { ...env };
  const runtimeSecrets: RuntimeSecretResolution[] = [];
  const resolveSecretReference = options.resolveSecretReference ?? resolveOnePasswordSecretReference;
  const runtimeSettings = await settingsStore.getRuntimeSettings();

  for (const [settingsKey, envKey] of Object.entries(RUNTIME_SETTINGS_ENV_MAP)) {
    if (hasValue(merged[envKey])) {
      continue;
    }

    const value = runtimeSettings[settingsKey as keyof typeof runtimeSettings];
    if (hasValue(value)) {
      merged[envKey] = value;
    }
  }

  for (const name of RUNTIME_SECRET_NAMES) {
    const envValue = merged[name];

    if (hasValue(envValue)) {
      runtimeSecrets.push({
        name,
        source: "env",
        configured: true,
        resolved: true,
        message: `${name} is configured in the process environment.`
      });
      continue;
    }

    const storedValue = await settingsStore.getSecretValue(name, "platform");
    if (!hasValue(storedValue)) {
      runtimeSecrets.push({
        name,
        source: "missing",
        configured: false,
        resolved: false,
        message: `${name} is missing from env and the control-plane store.`
      });
      continue;
    }

    const resolvedStoredValue = storedValue as string;

    if (isOnePasswordSecretReference(resolvedStoredValue)) {
      const resolvedValue = await resolveSecretReference(resolvedStoredValue);
      if (hasValue(resolvedValue)) {
        merged[name] = resolvedValue;
        runtimeSecrets.push({
          name,
          source: "stored_reference_resolved",
          configured: true,
          resolved: true,
          reference: resolvedStoredValue,
          message: `${name} resolved from a stored 1Password reference.`
        });
        continue;
      }

      runtimeSecrets.push({
        name,
        source: "stored_reference_unresolved",
        configured: true,
        resolved: false,
        reference: resolvedStoredValue,
        message: `${name} is stored as a 1Password reference but could not be resolved.`
      });
      continue;
    }

    merged[name] = resolvedStoredValue;
    runtimeSecrets.push({
      name,
      source: "stored_value",
      configured: true,
      resolved: true,
      message: `${name} resolved from the control-plane store.`
    });
  }

  return {
    env: merged,
    runtimeSecrets
  };
}

export async function buildEffectiveRuntimeEnv(
  env: Record<string, string | undefined>,
  settingsStore: SettingsStore,
  options: {
    resolveSecretReference?: RuntimeSecretResolver;
  } = {}
) {
  const state = await resolveEffectiveRuntimeState(env, settingsStore, options);
  return state.env;
}

export async function buildEffectiveRuntimeEnvFromValues(
  env: Record<string, string | undefined>,
  storedSecrets: Partial<Record<ProviderSecretName, string | undefined>>,
  options: {
    resolveSecretReference?: RuntimeSecretResolver;
  } = {}
) {
  const merged = { ...env };
  const resolveSecretReference = options.resolveSecretReference ?? resolveOnePasswordSecretReference;

  for (const name of RUNTIME_SECRET_NAMES) {
    if (hasValue(merged[name])) {
      continue;
    }

    const storedValue = storedSecrets[name];
    if (!hasValue(storedValue)) {
      continue;
    }

    const resolvedStoredValue = storedValue as string;

    if (isOnePasswordSecretReference(resolvedStoredValue)) {
      const resolvedValue = await resolveSecretReference(resolvedStoredValue);
      if (hasValue(resolvedValue)) {
        merged[name] = resolvedValue;
      }
      continue;
    }

    merged[name] = resolvedStoredValue;
  }

  return merged;
}
