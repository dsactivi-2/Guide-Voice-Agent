import type { CallStore } from "./call-store.js";
import type { SettingsStore } from "./settings-store.js";

function formatPersistentStoreReadinessMessage(
  error: unknown,
  input: {
    service: "api" | "voice-gateway" | "workers";
    store: "settings" | "calls";
  }
) {
  const code =
    typeof error === "object" && error !== null && "code" in error ? String(error.code) : null;
  const details = error instanceof Error ? error.message : String(error ?? "unknown_error");

  if (code === "P2021") {
    return `${input.service} cannot start with SETTINGS_STORE_DRIVER=prisma because Prisma tables for the ${input.store} store are missing. Run \`pnpm --filter @voicesales/db db:push\` against the configured DATABASE_URL and restart. Original error: ${details}`;
  }

  if (code === "P1001") {
    return `${input.service} cannot start with SETTINGS_STORE_DRIVER=prisma because PostgreSQL is unreachable at DATABASE_URL. Start the database, verify connectivity, and restart. Original error: ${details}`;
  }

  if (code === "P1000") {
    return `${input.service} cannot start with SETTINGS_STORE_DRIVER=prisma because PostgreSQL authentication failed for DATABASE_URL. Verify credentials and restart. Original error: ${details}`;
  }

  return `${input.service} cannot start with SETTINGS_STORE_DRIVER=prisma because the ${input.store} store readiness check failed. Original error: ${details}`;
}

export async function assertSettingsStoreReady(
  settingsStore: SettingsStore,
  service: "api" | "voice-gateway" | "workers"
) {
  try {
    await settingsStore.listProviderConfigs();
    await settingsStore.getRuntimeSettings();
    await settingsStore.listSecretDescriptors();
    await settingsStore.listWorkflowDefinitions();
    await settingsStore.listWebhookEndpoints();
  } catch (error) {
    throw new Error(
      formatPersistentStoreReadinessMessage(error, {
        service,
        store: "settings"
      })
    );
  }
}

export async function assertCallStoreReady(
  callStore: CallStore,
  service: "api" | "workers"
) {
  try {
    await callStore.listCalls();
    await callStore.listCallSessions();
    await callStore.listCallAttempts();
    await callStore.hasProcessedCarrierEvent("__readiness__", "__readiness__");
  } catch (error) {
    throw new Error(
      formatPersistentStoreReadinessMessage(error, {
        service,
        store: "calls"
      })
    );
  }
}
