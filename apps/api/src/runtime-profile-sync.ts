import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  providerConfigSchema,
  runtimeSettingsSchema,
  secretNameSchema,
  type ProviderConfig,
  type ProviderSecretName
} from "../../../packages/domain/src/index.js";
import type { SettingsStore } from "./store/settings-store.js";
import {
  parseEnvFile,
  resolveRuntimeProfilePath,
  resolveRuntimeProfileEnvFile
} from "../../voice-gateway/src/runtime-profile-lint.js";

const SYNC_SECRET_NAMES = secretNameSchema.options;

function hasValue(value: string | undefined) {
  return typeof value === "string" && value.trim().length > 0;
}

function isPlaceholder(value: string | undefined) {
  if (!hasValue(value)) {
    return true;
  }

  const normalized = value!.trim().toLowerCase();
  return (
    normalized === "replace-me" ||
    normalized === "proj_replace_me" ||
    normalized === "changeme"
  );
}

function getEffectiveValue(
  sharedEnv: Record<string, string | undefined>,
  profileEnv: Record<string, string | undefined>,
  key: string
) {
  return profileEnv[key] ?? sharedEnv[key];
}

export type RuntimeProfileSyncResult = {
  profile: string;
  status: "synced" | "missing_files";
  message: string;
  sharedEnvFile: string;
  profileEnvFile: string;
  syncedSecrets: ProviderSecretName[];
  runtimeSettings?: ReturnType<typeof runtimeSettingsSchema.parse>;
  providerConfig?: ProviderConfig;
  missingRuntimeFields: string[];
};

export type RuntimeProfileExportResult = {
  profile: string;
  status: "exported" | "missing_files";
  message: string;
  sharedEnvFile: string;
  profileEnvFile: string;
  exportedSecrets: ProviderSecretName[];
  skippedSecrets: ProviderSecretName[];
  exportedRuntimeFields: string[];
  missingRuntimeFields: string[];
  createdProfileEnvFile: boolean;
};

export async function applyRuntimeProfileSync(
  settingsStore: SettingsStore,
  input: {
    profile: string;
    sharedEnvFile?: string;
    profileEnvFile?: string;
  }
) {
  const existingProvider = (await settingsStore.listProviderConfigs()).find(
    (item) => item.provider === "telnyx"
  );
  const result = syncRuntimeProfileFiles({
    ...input,
    existingProviderConfig: existingProvider
  });

  if (result.status === "synced") {
    const profileEnv = parseEnvFile(result.profileEnvFile);

    for (const name of result.syncedSecrets) {
      const value = profileEnv[name];
      if (value && value.trim()) {
        await settingsStore.saveSecretDescriptor({
          name,
          scope: "platform",
          value
        });
      }
    }

    if (result.providerConfig) {
      await settingsStore.saveProviderConfig(result.providerConfig);
    }

    if (result.runtimeSettings) {
      await settingsStore.saveRuntimeSettings(result.runtimeSettings);
    }
  }

  return result;
}

function isSecretReference(value: string | undefined) {
  return Boolean(value && value.trim().startsWith("op://"));
}

function mergeEnvFileValues(existingContent: string, updates: Record<string, string | undefined>) {
  const lines = existingContent.length > 0 ? existingContent.split(/\r?\n/) : [];
  const remaining = new Map(
    Object.entries(updates).filter(([, value]) => hasValue(value)) as Array<[string, string]>
  );

  const mergedLines = lines.map((rawLine) => {
    const separator = rawLine.indexOf("=");
    if (separator < 0) {
      return rawLine;
    }

    const key = rawLine.slice(0, separator).trim();
    const nextValue = remaining.get(key);
    if (!nextValue) {
      return rawLine;
    }

    remaining.delete(key);
    return `${key}=${nextValue}`;
  });

  for (const [key, value] of remaining.entries()) {
    mergedLines.push(`${key}=${value}`);
  }

  return `${mergedLines.filter((line, index, source) => !(line.length === 0 && index === source.length - 1)).join("\n")}\n`;
}

export async function exportRuntimeProfileToFiles(
  settingsStore: SettingsStore,
  input: {
    profile: string;
    sharedEnvFile?: string;
    profileEnvFile?: string;
  }
) {
  const sharedEnvFile = resolveRuntimeProfilePath(input.sharedEnvFile ?? ".env");
  const profileEnvFile = resolveRuntimeProfilePath(
    input.profileEnvFile ?? resolveRuntimeProfileEnvFile(input.profile)
  );

  if (!existsSync(sharedEnvFile)) {
    return {
      profile: input.profile,
      status: "missing_files" as const,
      message: `Shared env file is missing: ${sharedEnvFile}`,
      sharedEnvFile,
      profileEnvFile,
      exportedSecrets: [],
      skippedSecrets: [],
      exportedRuntimeFields: [],
      missingRuntimeFields: [
        "TELNYX_CONNECTION_ID",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID",
        "TELNYX_DEFAULT_CALLER_NUMBER"
      ],
      createdProfileEnvFile: false
    } satisfies RuntimeProfileExportResult;
  }

  const providerConfig = (await settingsStore.listProviderConfigs()).find(
    (item) => item.provider === "telnyx"
  );
  const runtimeSettings = await settingsStore.getRuntimeSettings();
  const createdProfileEnvFile = !existsSync(profileEnvFile);
  const existingProfileContent = createdProfileEnvFile ? "" : readFileSync(profileEnvFile, "utf8");

  const secretUpdates: Partial<Record<ProviderSecretName, string>> = {};
  const exportedSecrets: ProviderSecretName[] = [];
  const skippedSecrets: ProviderSecretName[] = [];

  for (const name of SYNC_SECRET_NAMES) {
    const value = await settingsStore.getSecretValue(name, "platform");
    if (isSecretReference(value)) {
      secretUpdates[name] = value!.trim();
      exportedSecrets.push(name);
      continue;
    }

    skippedSecrets.push(name);
  }

  const runtimeUpdates = {
    TELNYX_CONNECTION_ID: providerConfig?.connectionId,
    TELNYX_OUTBOUND_VOICE_PROFILE_ID: providerConfig?.outboundVoiceProfileId,
    TELNYX_DEFAULT_CALLER_NUMBER: providerConfig?.defaultFromNumber,
    TELNYX_DAILY_SPEND_LIMIT:
      typeof providerConfig?.dailySpendLimit === "number"
        ? String(providerConfig.dailySpendLimit)
        : undefined,
    TELNYX_CONCURRENT_CALL_LIMIT:
      typeof providerConfig?.concurrentCallLimit === "number"
        ? String(providerConfig.concurrentCallLimit)
        : undefined,
    VOICE_SALES_PROJECT_ID: runtimeSettings.defaultProjectId,
    OPENAI_PROJECT_ID: runtimeSettings.openAiProjectId,
    API_PUBLIC_BASE_URL: runtimeSettings.apiPublicBaseUrl,
    VOICE_GATEWAY_PUBLIC_BASE_URL: runtimeSettings.voiceGatewayPublicBaseUrl,
    TEST_TARGET_NUMBER_1: runtimeSettings.testTargetNumber1,
    TEST_TARGET_NUMBER_2: runtimeSettings.testTargetNumber2,
    VOICE_RUNTIME_MODEL: runtimeSettings.voiceRuntimeModel,
    VOICE_RUNTIME_VOICE: runtimeSettings.voiceRuntimeVoice,
    VOICE_RUNTIME_LANGUAGE: runtimeSettings.voiceRuntimeLanguage,
    VOICE_AGENT_NAME: runtimeSettings.voiceAgentName,
    VOICE_AGENT_INSTRUCTIONS: runtimeSettings.voiceAgentInstructions,
    VOICE_INITIAL_RESPONSE: runtimeSettings.voiceInitialResponse
  } satisfies Record<string, string | undefined>;

  const exportedRuntimeFields = Object.entries(runtimeUpdates)
    .filter(([, value]) => hasValue(value))
    .map(([key]) => key);
  const missingRuntimeFields = [
    isPlaceholder(runtimeUpdates.TELNYX_CONNECTION_ID) ? "TELNYX_CONNECTION_ID" : null,
    isPlaceholder(runtimeUpdates.TELNYX_OUTBOUND_VOICE_PROFILE_ID)
      ? "TELNYX_OUTBOUND_VOICE_PROFILE_ID"
      : null,
    isPlaceholder(runtimeUpdates.TELNYX_DEFAULT_CALLER_NUMBER)
      ? "TELNYX_DEFAULT_CALLER_NUMBER"
      : null
  ].filter((item): item is string => Boolean(item));

  mkdirSync(dirname(profileEnvFile), { recursive: true });
  const nextProfileContent = mergeEnvFileValues(existingProfileContent, {
    ...runtimeUpdates,
    ...secretUpdates
  });
  writeFileSync(profileEnvFile, nextProfileContent);

  return {
    profile: input.profile,
    status: "exported" as const,
    message:
      missingRuntimeFields.length === 0
        ? `Exported ${exportedSecrets.length} secret references and ${exportedRuntimeFields.length} runtime fields to profile ${input.profile}.`
        : `Exported ${exportedSecrets.length} secret references and ${exportedRuntimeFields.length} runtime fields to profile ${input.profile}. Missing provider runtime fields: ${missingRuntimeFields.join(", ")}.`,
    sharedEnvFile,
    profileEnvFile,
    exportedSecrets,
    skippedSecrets,
    exportedRuntimeFields,
    missingRuntimeFields,
    createdProfileEnvFile
  } satisfies RuntimeProfileExportResult;
}

export function syncRuntimeProfileDefinition(input: {
  profile: string;
  sharedEnv: Record<string, string | undefined>;
  profileEnv: Record<string, string | undefined>;
  existingProviderConfig?: ProviderConfig;
}) {
  const existingTelnyxProviderConfig =
    input.existingProviderConfig?.provider === "telnyx" ? input.existingProviderConfig : undefined;
  const syncedSecrets = SYNC_SECRET_NAMES.filter((name) => hasValue(input.profileEnv[name]));
  const connectionId = getEffectiveValue(input.sharedEnv, input.profileEnv, "TELNYX_CONNECTION_ID");
  const outboundVoiceProfileId = getEffectiveValue(
    input.sharedEnv,
    input.profileEnv,
    "TELNYX_OUTBOUND_VOICE_PROFILE_ID"
  );
  const defaultFromNumber = getEffectiveValue(
    input.sharedEnv,
    input.profileEnv,
    "TELNYX_DEFAULT_CALLER_NUMBER"
  );

  const missingRuntimeFields = [
    isPlaceholder(connectionId) ? "TELNYX_CONNECTION_ID" : null,
    isPlaceholder(outboundVoiceProfileId) ? "TELNYX_OUTBOUND_VOICE_PROFILE_ID" : null,
    isPlaceholder(defaultFromNumber) ? "TELNYX_DEFAULT_CALLER_NUMBER" : null
  ].filter((item): item is string => Boolean(item));

  const providerConfig =
    missingRuntimeFields.length === 0
      ? providerConfigSchema.parse({
          provider: "telnyx",
          connectionId,
          outboundVoiceProfileId,
          defaultFromNumber,
          dailySpendLimit: Number(
            getEffectiveValue(input.sharedEnv, input.profileEnv, "TELNYX_DAILY_SPEND_LIMIT") ??
              existingTelnyxProviderConfig?.dailySpendLimit ??
              20
          ),
          concurrentCallLimit: Number(
            getEffectiveValue(input.sharedEnv, input.profileEnv, "TELNYX_CONCURRENT_CALL_LIMIT") ??
              existingTelnyxProviderConfig?.concurrentCallLimit ??
              2
          )
        })
      : undefined;
  const runtimeSettings = runtimeSettingsSchema.parse({
    defaultProjectId: getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_SALES_PROJECT_ID") ?? "",
    openAiProjectId: getEffectiveValue(input.sharedEnv, input.profileEnv, "OPENAI_PROJECT_ID") ?? "",
    apiPublicBaseUrl: getEffectiveValue(input.sharedEnv, input.profileEnv, "API_PUBLIC_BASE_URL") ?? "",
    voiceGatewayPublicBaseUrl:
      getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_GATEWAY_PUBLIC_BASE_URL") ?? "",
    testTargetNumber1: getEffectiveValue(input.sharedEnv, input.profileEnv, "TEST_TARGET_NUMBER_1") ?? "",
    testTargetNumber2: getEffectiveValue(input.sharedEnv, input.profileEnv, "TEST_TARGET_NUMBER_2") ?? "",
    voiceRuntimeModel: getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_RUNTIME_MODEL") ?? "",
    voiceRuntimeVoice: getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_RUNTIME_VOICE") ?? "",
    voiceRuntimeLanguage:
      getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_RUNTIME_LANGUAGE") ?? "",
    voiceAgentName: getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_AGENT_NAME") ?? "",
    voiceAgentInstructions:
      getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_AGENT_INSTRUCTIONS") ?? "",
    voiceInitialResponse:
      getEffectiveValue(input.sharedEnv, input.profileEnv, "VOICE_INITIAL_RESPONSE") ?? ""
  });

  return {
    profile: input.profile,
    status: "synced" as const,
    message:
      missingRuntimeFields.length === 0
        ? `Synced ${syncedSecrets.length} secrets and the Telnyx provider config from profile ${input.profile}.`
        : `Synced ${syncedSecrets.length} secrets from profile ${input.profile}. Missing provider runtime fields: ${missingRuntimeFields.join(", ")}.`,
    sharedEnvFile: "",
    profileEnvFile: "",
    syncedSecrets,
    runtimeSettings,
    providerConfig,
    missingRuntimeFields
  };
}

export function syncRuntimeProfileFiles(input: {
  profile: string;
  sharedEnvFile?: string;
  profileEnvFile?: string;
  existingProviderConfig?: ProviderConfig;
}) {
  const sharedEnvFile = resolveRuntimeProfilePath(input.sharedEnvFile ?? ".env");
  const profileEnvFile = resolveRuntimeProfilePath(
    input.profileEnvFile ?? resolveRuntimeProfileEnvFile(input.profile)
  );

  if (!existsSync(sharedEnvFile) || !existsSync(profileEnvFile)) {
    return {
      profile: input.profile,
      status: "missing_files" as const,
      message: !existsSync(sharedEnvFile)
        ? `Shared env file is missing: ${sharedEnvFile}`
        : `Profile env file is missing: ${profileEnvFile}`,
      sharedEnvFile,
      profileEnvFile,
      syncedSecrets: [],
      missingRuntimeFields: [
        "TELNYX_CONNECTION_ID",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID",
        "TELNYX_DEFAULT_CALLER_NUMBER"
      ]
    };
  }

  const result = syncRuntimeProfileDefinition({
    profile: input.profile,
    sharedEnv: parseEnvFile(sharedEnvFile),
    profileEnv: parseEnvFile(profileEnvFile),
    existingProviderConfig: input.existingProviderConfig
  });

  return {
    ...result,
    sharedEnvFile,
    profileEnvFile
  };
}
