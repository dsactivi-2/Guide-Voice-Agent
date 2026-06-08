import cors from "@fastify/cors";
import rawBody from "fastify-raw-body";
import Fastify from "fastify";
import {
  buildEffectiveSecretDescriptors,
  buildEffectiveRuntimeEnv,
  resolveEffectiveRuntimeState
} from "../../api/src/runtime-env.js";
import { applyRuntimeProfileSync } from "../../api/src/runtime-profile-sync.js";
import type { RuntimeSecretResolver } from "../../api/src/secret-resolver.js";
import {
  getDefaultSettingsStore,
  type SettingsStore
} from "../../api/src/store/settings-store.js";
import { assertSettingsStoreReady } from "../../api/src/store/persistent-store-readiness.js";
import { resolveRuntimeProfileEnvFile } from "./runtime-profile-lint.js";
import { buildPublicRoutingManifest, getProviderHealthSnapshot } from "./config.js";
import { runLiveRuntimeAudit } from "./live-runtime-audit.js";
import { normalizeTelnyxEvent } from "./normalize-telnyx-event.js";
import { buildRealtimeSessionBlueprint } from "./openai-realtime-agent.js";
import { validateOpenAiRealtimeRuntime } from "./openai-runtime.js";
import { runPublicRoutingAudit } from "./public-routing-audit.js";
import {
  handleOpenAiSipWebhook,
  type OpenAiWebhookVerifier
} from "./openai-sip-webhook.js";
import type { OpenAiSidebandConnector } from "./openai-sideband.js";
import { validateTelnyxRuntime } from "./telnyx-runtime.js";

type BuildVoiceGatewayOptions = {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  verifyOpenAiWebhook?: OpenAiWebhookVerifier;
  sidebandConnector?: OpenAiSidebandConnector;
  settingsStore?: SettingsStore;
  resolveSecretReference?: RuntimeSecretResolver;
  runtimeProfilePaths?: {
    sharedEnvFile?: string;
    resolveProfileEnvFile?: (profile: string) => string;
  };
};

export function buildVoiceGateway(options: BuildVoiceGatewayOptions = {}) {
  const app = Fastify({ logger: false });
  void app.register(cors, {
    origin: true
  });
  void app.register(rawBody, {
    field: "rawBody",
    global: false,
    runFirst: true,
    encoding: "utf8"
  });
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const verifyOpenAiWebhook = options.verifyOpenAiWebhook;
  const sidebandConnector = options.sidebandConnector;
  const settingsStore = options.settingsStore ?? getDefaultSettingsStore();
  const runtimeProfileSyncName = env.RUNTIME_PROFILE_SYNC_NAME?.trim();
  const usePrismaBackedSettingsStore =
    env.SETTINGS_STORE_DRIVER === "prisma" && options.settingsStore === undefined;
  if (usePrismaBackedSettingsStore) {
    app.addHook("onReady", async () => {
      await assertSettingsStoreReady(settingsStore, "voice-gateway");
    });
  }
  if (runtimeProfileSyncName) {
    app.addHook("onReady", async () => {
      await applyRuntimeProfileSync(settingsStore, {
        profile: runtimeProfileSyncName,
        sharedEnvFile: options.runtimeProfilePaths?.sharedEnvFile,
        profileEnvFile:
          options.runtimeProfilePaths?.resolveProfileEnvFile?.(runtimeProfileSyncName) ??
          resolveRuntimeProfileEnvFile(runtimeProfileSyncName)
      });
    });
  }
  app.get("/health", async () => ({
    status: "ok",
    service: "voice-gateway"
  }));
  app.get("/provider-health", async () => {
    const providerConfigs = await settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(env, settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    return getProviderHealthSnapshot(runtimeState.env, providerConfigs, runtimeState.runtimeSecrets);
  });
  app.get("/provider-health/routing-manifest", async () => {
    const providerConfigs = await settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(env, settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    return buildPublicRoutingManifest(runtimeState.env, providerConfigs);
  });
  app.get("/provider-health/public-audit", async () => {
    const providerConfigs = await settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(env, settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    return runPublicRoutingAudit(runtimeState.env, fetchImpl, providerConfigs);
  });
  app.get("/provider-health/live-audit", async () => {
    const providerConfigs = await settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(env, settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    return runLiveRuntimeAudit(
      runtimeState.env,
      fetchImpl,
      providerConfigs,
      runtimeState.runtimeSecrets
    );
  });
  app.get("/provider-health/telnyx/validate", async () => {
    const providerConfigs = await settingsStore.listProviderConfigs();
    const runtimeEnv = await buildEffectiveRuntimeEnv(env, settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    return validateTelnyxRuntime(runtimeEnv, fetchImpl, providerConfigs);
  });
  app.post("/provider-health/openai/validate", async (request, reply) => {
    try {
      const runtimeState = await resolveEffectiveRuntimeState(env, settingsStore, {
        resolveSecretReference: options.resolveSecretReference
      });
      const providerConfigs = await settingsStore.listProviderConfigs();
      const secretDescriptors = buildEffectiveSecretDescriptors(
        runtimeState.runtimeSecrets,
        await settingsStore.listSecretDescriptors()
      );
      const payload = request.body as {
        providerConfigs?: unknown[];
        secretDescriptors?: unknown[];
      };

      return await validateOpenAiRealtimeRuntime(
        {
          ...(request.body as object),
          providerConfigs:
            payload.providerConfigs && payload.providerConfigs.length > 0
              ? payload.providerConfigs
              : providerConfigs,
          secretDescriptors:
            payload.secretDescriptors && payload.secretDescriptors.length > 0
              ? buildEffectiveSecretDescriptors(runtimeState.runtimeSecrets, payload.secretDescriptors as never)
              : secretDescriptors
        } as never,
        runtimeState.env,
        fetchImpl
      );
    } catch (error) {
      return reply.code(400).send({
        error: "invalid_openai_runtime_validation",
        message: error instanceof Error ? error.message : "unknown_error"
      });
    }
  });
  app.get("/webhooks/openai/realtime", async () => ({
    status: "ready",
    method: "POST",
    service: "voice-gateway"
  }));
  app.post("/webhooks/openai/realtime", { config: { rawBody: true } }, async (request, reply) => {
    try {
      const rawRequestBody =
        typeof request.rawBody === "string"
          ? request.rawBody
          : JSON.stringify(request.body ?? {});
      const runtimeEnv = await buildEffectiveRuntimeEnv(env, settingsStore, {
        resolveSecretReference: options.resolveSecretReference
      });
      return await handleOpenAiSipWebhook(
        rawRequestBody,
        request.headers,
        {
          env: runtimeEnv,
          fetchImpl,
          verifyWebhook: verifyOpenAiWebhook,
          sidebandConnector
        }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown_error";
      const statusCode =
        message === "openai_webhook_secret_missing" || message === "openai_api_key_missing"
          ? 503
          : message.startsWith("openai_call_accept_failed:") || message === "openai_call_accept_network_failed"
            ? 502
            : 400;

      return reply.code(statusCode).send({
        error: "openai_realtime_webhook_failed",
        message
      });
    }
  });
  app.post("/events/telnyx/normalize", async (request, reply) => {
    try {
      return normalizeTelnyxEvent(request.body);
    } catch (error) {
      return reply.code(400).send({
        error: "invalid_telnyx_event",
        message: error instanceof Error ? error.message : "unknown_error"
      });
    }
  });
  app.post("/sessions/blueprint", async (request, reply) => {
    try {
      const runtimeState = await resolveEffectiveRuntimeState(env, settingsStore, {
        resolveSecretReference: options.resolveSecretReference
      });
      const storedProviderConfigs = await settingsStore.listProviderConfigs();
      const storedSecretDescriptors = await settingsStore.listSecretDescriptors();
      const payload = (request.body ?? {}) as {
        providerConfigs?: unknown[];
        secretDescriptors?: unknown[];
      };
      const providerConfigs =
        payload.providerConfigs && payload.providerConfigs.length > 0
          ? payload.providerConfigs
          : storedProviderConfigs;
      const secretDescriptors =
        payload.secretDescriptors && payload.secretDescriptors.length > 0
          ? buildEffectiveSecretDescriptors(runtimeState.runtimeSecrets, payload.secretDescriptors as never)
          : buildEffectiveSecretDescriptors(runtimeState.runtimeSecrets, storedSecretDescriptors);

      return buildRealtimeSessionBlueprint(
        {
          ...(request.body as object),
          providerConfigs,
          secretDescriptors
        } as never,
        runtimeState.env
      );
    } catch (error) {
      return reply.code(400).send({
        error: "invalid_session_blueprint",
        message: error instanceof Error ? error.message : "unknown_error"
      });
    }
  });
  return app;
}
