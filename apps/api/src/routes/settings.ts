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
  listWebhookEndpoints,
  listProviderConfigs,
  listSecretDescriptors,
  listWorkflowDefinitions,
  saveWebhookEndpoint,
  saveProviderConfig,
  saveSecretDescriptor,
  saveWorkflowDefinition
} from "../store/settings-store.js";

const supportedProviders = supportedProviderSchema.options;

export const settingsRoutes: FastifyPluginAsync = async (app) => {
  app.get("/providers", async () => ({
    supportedProviders,
    items: listProviderConfigs(),
    schemas: {
      providerConfig: providerConfigSchema.toJSONSchema()
    }
  }));

  app.post("/providers", async (request, reply) => {
    const saved = saveProviderConfig(request.body);
    return reply.code(201).send(saved);
  });

  app.get("/secrets", async () => ({
    items: listSecretDescriptors(),
    schemas: {
      secretDescriptor: secretDescriptorSchema.toJSONSchema(),
      secretWrite: providerSecretWriteSchema.toJSONSchema()
    }
  }));

  app.post("/secrets", async (request, reply) => {
    const saved = saveSecretDescriptor(request.body);
    return reply.code(201).send(saved);
  });

  app.get("/workflows", async () => ({
    items: listWorkflowDefinitions(),
    schemas: {
      workflowDefinition: workflowDefinitionSchema.toJSONSchema()
    }
  }));

  app.post("/workflows", async (request, reply) => {
    const saved = saveWorkflowDefinition(request.body);
    return reply.code(201).send(saved);
  });

  app.get("/webhooks", async () => ({
    items: listWebhookEndpoints(),
    schemas: {
      webhookEndpoint: webhookEndpointSchema.toJSONSchema()
    }
  }));

  app.post("/webhooks", async (request, reply) => {
    const saved = saveWebhookEndpoint(request.body);
    return reply.code(201).send(saved);
  });
};
