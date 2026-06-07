import type { FastifyPluginAsync } from "fastify";
import {
  providerConfigSchema,
  providerSecretWriteSchema,
  secretDescriptorSchema,
  supportedProviderSchema
} from "../../../../packages/domain/src/index.js";
import {
  listProviderConfigs,
  listSecretDescriptors,
  saveProviderConfig,
  saveSecretDescriptor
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
};
