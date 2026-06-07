import type { FastifyPluginAsync } from "fastify";
import {
  providerConfigSchema,
  secretDescriptorSchema,
  supportedProviderSchema
} from "../../../../packages/domain/src/index.js";

const supportedProviders = supportedProviderSchema.options;

const secretItems = [
  {
    name: "OPENAI_API_KEY",
    scope: "platform",
    status: "missing"
  },
  {
    name: "TELNYX_API_KEY",
    scope: "platform",
    status: "missing"
  }
];

export const settingsRoutes: FastifyPluginAsync = async (app) => {
  app.get("/providers", async () => ({
    supportedProviders,
    schemas: {
      providerConfig: providerConfigSchema.toJSONSchema()
    }
  }));

  app.get("/secrets", async () => ({
    items: secretItems.map((item) => secretDescriptorSchema.parse(item))
  }));
};
