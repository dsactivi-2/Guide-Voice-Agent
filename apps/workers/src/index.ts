import { getDefaultCallStore } from "../../api/src/store/call-store.js";
import { getDefaultSettingsStore } from "../../api/src/store/settings-store.js";
import { assertCallStoreReady, assertSettingsStoreReady } from "../../api/src/store/persistent-store-readiness.js";
import { applyRuntimeProfileSync } from "../../api/src/runtime-profile-sync.js";
import type { RuntimeSecretResolver } from "../../api/src/secret-resolver.js";
export { processDryRunCallJob, simulateDryRunCall } from "./dry-run-call.js";
export { processLiveCallStartJob } from "./live-start-call.js";
export { processTelnyxRuntimeEventJob } from "./telnyx-event-call.js";
export {
  createBullmqCallDispatch,
  createCallDispatch,
  createMemoryCallDispatch,
  registerBullmqDryRunWorker,
  registerBullmqLiveStartWorker,
  registerBullmqTelnyxEventWorker
} from "./runtime-queue.js";

export function describeWorkerRuntime() {
  const driver = process.env.CALL_RUNTIME_DRIVER ?? "memory";
  return {
    service: "workers",
    status: "bootstrapped",
    driver,
    runtimeProfileSyncName: process.env.RUNTIME_PROFILE_SYNC_NAME ?? null
  };
}

let workers:
  | {
      dryRun: { waitUntilReady: () => Promise<unknown>; close: () => Promise<void> };
      liveStart: { waitUntilReady: () => Promise<unknown>; close: () => Promise<void> };
      telnyxEvent: { waitUntilReady: () => Promise<unknown>; close: () => Promise<void> };
    }
  | undefined;

type StartWorkerRuntimeOptions = {
  env?: Record<string, string | undefined>;
  settingsStore?: ReturnType<typeof getDefaultSettingsStore>;
  callStore?: ReturnType<typeof getDefaultCallStore>;
  resolveSecretReference?: RuntimeSecretResolver;
  runtimeProfilePaths?: {
    sharedEnvFile?: string;
    resolveProfileEnvFile?: (profile: string) => string;
  };
};

export async function startWorkerRuntime(options: StartWorkerRuntimeOptions = {}) {
  const env = options.env ?? process.env;
  const settingsStore = options.settingsStore ?? getDefaultSettingsStore();
  const callStore = options.callStore ?? getDefaultCallStore();
  const runtimeProfileSyncName = env.RUNTIME_PROFILE_SYNC_NAME?.trim();
  const usePrismaBackedStores =
    env.SETTINGS_STORE_DRIVER === "prisma" &&
    options.settingsStore === undefined &&
    options.callStore === undefined;

  if (usePrismaBackedStores) {
    await assertSettingsStoreReady(settingsStore, "workers");
    await assertCallStoreReady(callStore, "workers");
  }

  if (runtimeProfileSyncName) {
    await applyRuntimeProfileSync(settingsStore, {
      profile: runtimeProfileSyncName,
      sharedEnvFile: options.runtimeProfilePaths?.sharedEnvFile,
      profileEnvFile: options.runtimeProfilePaths?.resolveProfileEnvFile?.(runtimeProfileSyncName)
    });
  }

  if ((env.CALL_RUNTIME_DRIVER ?? "memory") !== "bullmq") {
    return null;
  }

  if (!workers) {
    const { registerBullmqDryRunWorker, registerBullmqLiveStartWorker, registerBullmqTelnyxEventWorker } =
      await import("./runtime-queue.js");
    workers = {
      dryRun: registerBullmqDryRunWorker(callStore, env),
      liveStart: registerBullmqLiveStartWorker(callStore, settingsStore, env, {
        resolveSecretReference: options.resolveSecretReference
      }),
      telnyxEvent: registerBullmqTelnyxEventWorker(callStore, env)
    };
    await Promise.all([
      workers.dryRun.waitUntilReady(),
      workers.liveStart.waitUntilReady(),
      workers.telnyxEvent.waitUntilReady()
    ]);
  }

  return {
    waitUntilReady: async () =>
      Promise.all([
        workers?.dryRun.waitUntilReady(),
        workers?.liveStart.waitUntilReady(),
        workers?.telnyxEvent.waitUntilReady()
      ]),
    close: async () =>
      Promise.all([workers?.dryRun.close(), workers?.liveStart.close(), workers?.telnyxEvent.close()]).then(
        () => undefined
      )
  };
}
