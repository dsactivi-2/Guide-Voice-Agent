import type { FastifyPluginAsync } from "fastify";
import {
  providerConfigSchema,
  providerSecretWriteSchema,
  runtimeSettingsSchema,
  secretDescriptorSchema,
  webhookEndpointSchema,
  workflowDefinitionSchema,
  supportedProviderSchema
} from "../../../../packages/domain/src/index.js";
import {
  lintRuntimeProfileFiles,
  resolveRuntimeProfileEnvFile
} from "../../../voice-gateway/src/runtime-profile-lint.js";
import {
  applyRuntimeProfileSync,
  exportRuntimeProfileToFiles
} from "../runtime-profile-sync.js";
import {
  buildPublicRoutingManifest,
  getProviderHealthSnapshot
} from "../../../voice-gateway/src/config.js";
import {
  runLiveRuntimeAudit
} from "../../../voice-gateway/src/live-runtime-audit.js";
import {
  runPublicRoutingAudit
} from "../../../voice-gateway/src/public-routing-audit.js";
import {
  bootstrapTelnyxProviderConfig,
  discoverTelnyxProviderConfig
} from "../telnyx-provider-discovery.js";
import {
  buildEffectiveRuntimeEnv,
  buildEffectiveSecretDescriptors,
  resolveEffectiveRuntimeState
} from "../runtime-env.js";
import {
  type SettingsStore
} from "../store/settings-store.js";
import type { CallStore } from "../store/call-store.js";
import type { RuntimeSecretResolver } from "../secret-resolver.js";

const supportedProviders = supportedProviderSchema.options;

type SettingsRouteOptions = {
  settingsStore: SettingsStore;
  callStore?: CallStore;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  resolveSecretReference?: RuntimeSecretResolver;
  runtimeProfilePaths?: {
    sharedEnvFile?: string;
    resolveProfileEnvFile?: (profile: string) => string;
  };
};

export const settingsRoutes: FastifyPluginAsync<SettingsRouteOptions> = async (app, options) => {
  app.get("/providers", async () => ({
    supportedProviders,
    items: await options.settingsStore.listProviderConfigs(),
    schemas: {
      providerConfig: providerConfigSchema.toJSONSchema()
    }
  }));

  app.post("/providers", async (request, reply) => {
    const saved = await options.settingsStore.saveProviderConfig(request.body);
    return reply.code(201).send(saved);
  });

  app.get("/runtime-settings", async () => ({
    item: await options.settingsStore.getRuntimeSettings(),
    schemas: {
      runtimeSettings: runtimeSettingsSchema.toJSONSchema()
    }
  }));

  app.post("/runtime-settings", async (request, reply) => {
    const saved = await options.settingsStore.saveRuntimeSettings(request.body);
    return reply.code(201).send(saved);
  });

  app.post("/providers/telnyx/discover", async (_request, reply) => {
    const existingProvider = (await options.settingsStore.listProviderConfigs()).find(
      (item) => item.provider === "telnyx"
    );
    const runtimeEnv = await buildEffectiveRuntimeEnv(
      options.env ?? process.env,
      options.settingsStore,
      {
        resolveSecretReference: options.resolveSecretReference
      }
    );
    const result = await discoverTelnyxProviderConfig(
      runtimeEnv,
      existingProvider,
      options.fetchImpl ?? fetch
    );

    if (result.providerConfig) {
      await options.settingsStore.saveProviderConfig(result.providerConfig);
    }

    return reply.code(200).send(result);
  });

  app.post("/providers/telnyx/bootstrap", async (request, reply) => {
    const payload = (request.body ?? {}) as {
      connectionName?: string;
      profileName?: string;
    };
    const existingProvider = (await options.settingsStore.listProviderConfigs()).find(
      (item) => item.provider === "telnyx"
    );
    const runtimeEnv = await buildEffectiveRuntimeEnv(
      options.env ?? process.env,
      options.settingsStore,
      {
        resolveSecretReference: options.resolveSecretReference
      }
    );
    const result = await bootstrapTelnyxProviderConfig(
      runtimeEnv,
      existingProvider,
      payload,
      options.fetchImpl ?? fetch
    );

    if (result.providerConfig) {
      await options.settingsStore.saveProviderConfig(result.providerConfig);
    }

    return reply.code(200).send(result);
  });

  app.get("/secrets", async () => {
    const storedSecretDescriptors = await options.settingsStore.listSecretDescriptors();
    const runtimeState = await resolveEffectiveRuntimeState(
      options.env ?? process.env,
      options.settingsStore,
      {
        resolveSecretReference: options.resolveSecretReference
      }
    );

    return {
      items: buildEffectiveSecretDescriptors(
        runtimeState.runtimeSecrets,
        storedSecretDescriptors
      ),
      runtimeSecrets: runtimeState.runtimeSecrets,
      schemas: {
        secretDescriptor: secretDescriptorSchema.toJSONSchema(),
        secretWrite: providerSecretWriteSchema.toJSONSchema()
      }
    };
  });

  app.post("/secrets", async (request, reply) => {
    const saved = await options.settingsStore.saveSecretDescriptor(request.body);
    return reply.code(201).send(saved);
  });

  app.get("/workflows", async () => ({
    items: await options.settingsStore.listWorkflowDefinitions(),
    schemas: {
      workflowDefinition: workflowDefinitionSchema.toJSONSchema()
    }
  }));

  app.post("/workflows", async (request, reply) => {
    const saved = await options.settingsStore.saveWorkflowDefinition(request.body);
    return reply.code(201).send(saved);
  });

  app.get("/webhooks", async () => ({
    items: await options.settingsStore.listWebhookEndpoints(),
    schemas: {
      webhookEndpoint: webhookEndpointSchema.toJSONSchema()
    }
  }));

  app.get("/runtime-profile/lint", async (request, reply) => {
    const query = (request.query ?? {}) as {
      profile?: string;
    };
    const profile = query.profile?.trim() || "default";
    const result = lintRuntimeProfileFiles({
      profile,
      sharedEnvFile: options.runtimeProfilePaths?.sharedEnvFile,
      profileEnvFile:
        options.runtimeProfilePaths?.resolveProfileEnvFile?.(profile) ??
        resolveRuntimeProfileEnvFile(profile)
    });

    return reply.code(200).send(result);
  });

  app.post("/runtime-profile/sync", async (request, reply) => {
    const query = (request.query ?? {}) as {
      profile?: string;
    };
    const payload = (request.body ?? {}) as {
      profile?: string;
    };
    const profile = payload.profile?.trim() || query.profile?.trim() || "default";
    const result = await applyRuntimeProfileSync(options.settingsStore, {
      profile,
      sharedEnvFile: options.runtimeProfilePaths?.sharedEnvFile,
      profileEnvFile:
        options.runtimeProfilePaths?.resolveProfileEnvFile?.(profile) ??
        resolveRuntimeProfileEnvFile(profile)
    });

    return reply.code(200).send(result);
  });

  app.post("/runtime-profile/export", async (request, reply) => {
    const query = (request.query ?? {}) as {
      profile?: string;
    };
    const payload = (request.body ?? {}) as {
      profile?: string;
    };
    const profile = payload.profile?.trim() || query.profile?.trim() || "default";
    const result = await exportRuntimeProfileToFiles(options.settingsStore, {
      profile,
      sharedEnvFile: options.runtimeProfilePaths?.sharedEnvFile,
      profileEnvFile:
        options.runtimeProfilePaths?.resolveProfileEnvFile?.(profile) ??
        resolveRuntimeProfileEnvFile(profile)
    });

    return reply.code(200).send(result);
  });

  app.get("/live-runtime/snapshot", async () => {
    const providerConfigs = await options.settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(
      options.env ?? process.env,
      options.settingsStore,
      {
        resolveSecretReference: options.resolveSecretReference
      }
    );
    return getProviderHealthSnapshot(runtimeState.env, providerConfigs, runtimeState.runtimeSecrets);
  });

  app.get("/live-runtime/manifest", async () => {
    const providerConfigs = await options.settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(
      options.env ?? process.env,
      options.settingsStore,
      {
        resolveSecretReference: options.resolveSecretReference
      }
    );
    return buildPublicRoutingManifest(runtimeState.env, providerConfigs);
  });

  app.get("/live-runtime/public-audit", async () => {
    const providerConfigs = await options.settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(
      options.env ?? process.env,
      options.settingsStore,
      {
        resolveSecretReference: options.resolveSecretReference
      }
    );
    return runPublicRoutingAudit(runtimeState.env, options.fetchImpl ?? fetch, providerConfigs);
  });

  app.get("/live-runtime/audit", async () => {
    const providerConfigs = await options.settingsStore.listProviderConfigs();
    const runtimeState = await resolveEffectiveRuntimeState(
      options.env ?? process.env,
      options.settingsStore,
      {
        resolveSecretReference: options.resolveSecretReference
      }
    );
    return runLiveRuntimeAudit(
      runtimeState.env,
      options.fetchImpl ?? fetch,
      providerConfigs,
      runtimeState.runtimeSecrets
    );
  });

  app.post("/webhooks", async (request, reply) => {
    const saved = await options.settingsStore.saveWebhookEndpoint(request.body);
    return reply.code(201).send(saved);
  });

  app.post("/reset", async () => {
    await options.settingsStore.reset();
    await options.callStore?.reset();

    return {
      status: "ok"
    };
  });
};
