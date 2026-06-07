import type { FastifyPluginAsync } from "fastify";
import {
  providerConfigSchema,
  providerSecretWriteSchema,
  secretDescriptorSchema,
  webhookEndpointSchema,
  workflowDefinitionSchema,
  supportedProviderSchema
} from "../../../../packages/domain/src/index.js";
import {
  type SettingsStore
} from "../store/settings-store.js";
import type { CallStore } from "../store/call-store.js";

const supportedProviders = supportedProviderSchema.options;

type SettingsRouteOptions = {
  settingsStore: SettingsStore;
  callStore?: CallStore;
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

  app.get("/secrets", async () => ({
    items: await options.settingsStore.listSecretDescriptors(),
    schemas: {
      secretDescriptor: secretDescriptorSchema.toJSONSchema(),
      secretWrite: providerSecretWriteSchema.toJSONSchema()
    }
  }));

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
