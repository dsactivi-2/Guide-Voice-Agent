import cors from "@fastify/cors";
import Fastify from "fastify";
import rawBody from "fastify-raw-body";
import { healthRoutes } from "./routes/health.js";
import { campaignRoutes } from "./routes/campaigns.js";
import { callRoutes } from "./routes/calls.js";
import { projectRoutes } from "./routes/projects.js";
import { settingsRoutes } from "./routes/settings.js";
import { applyRuntimeProfileSync } from "./runtime-profile-sync.js";
import { createCallDispatch, type CallDispatch } from "../../workers/src/runtime-queue.js";
import {
  getDefaultCallStore,
  type CallStore
} from "./store/call-store.js";
import {
  getDefaultSettingsStore,
  type SettingsStore
} from "./store/settings-store.js";
import { assertCallStoreReady, assertSettingsStoreReady } from "./store/persistent-store-readiness.js";
import type { RuntimeSecretResolver } from "./secret-resolver.js";

type BuildServerOptions = {
  settingsStore?: SettingsStore;
  callStore?: CallStore;
  callDispatch?: CallDispatch;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  resolveSecretReference?: RuntimeSecretResolver;
  runtimeProfilePaths?: {
    sharedEnvFile?: string;
    resolveProfileEnvFile?: (profile: string) => string;
  };
};

export function buildServer(options: BuildServerOptions = {}) {
  const app = Fastify({ logger: false });
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const settingsStore = options.settingsStore ?? getDefaultSettingsStore();
  const callStore = options.callStore ?? getDefaultCallStore();
  const callDispatch =
    options.callDispatch ??
    createCallDispatch(callStore, settingsStore, env, fetchImpl, {
      resolveSecretReference: options.resolveSecretReference
    });
  const runtimeProfileSyncName = env.RUNTIME_PROFILE_SYNC_NAME?.trim();
  const usePrismaBackedStores =
    env.SETTINGS_STORE_DRIVER === "prisma" &&
    options.settingsStore === undefined &&
    options.callStore === undefined;
  if (usePrismaBackedStores) {
    app.addHook("onReady", async () => {
      await assertSettingsStoreReady(settingsStore, "api");
      await assertCallStoreReady(callStore, "api");
    });
  }
  void app.register(rawBody, {
    field: "rawBody",
    global: false,
    encoding: "utf8",
    runFirst: true
  });
  void app.register(cors, { origin: true });
  void app.register(healthRoutes, { prefix: "/health" });
  void app.register(projectRoutes, { prefix: "/projects" });
  void app.register(campaignRoutes, { prefix: "/campaigns" });
  void app.register(callRoutes, {
    prefix: "/calls",
    settingsStore,
    callStore,
    callDispatch,
    env,
    fetchImpl,
    resolveSecretReference: options.resolveSecretReference
  });
  void app.register(settingsRoutes, {
    prefix: "/settings",
    settingsStore,
    callStore,
    env,
    fetchImpl,
    resolveSecretReference: options.resolveSecretReference,
    runtimeProfilePaths: options.runtimeProfilePaths
  });
  if (runtimeProfileSyncName) {
    app.addHook("onReady", async () => {
      await applyRuntimeProfileSync(settingsStore, {
        profile: runtimeProfileSyncName,
        sharedEnvFile: options.runtimeProfilePaths?.sharedEnvFile,
        profileEnvFile:
          options.runtimeProfilePaths?.resolveProfileEnvFile?.(runtimeProfileSyncName)
      });
    });
  }
  return app;
}
