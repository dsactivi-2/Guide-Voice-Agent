import { getPrismaClient } from "../../../../packages/db/src/client.js";
import {
  providerConfigSchema,
  providerSecretWriteSchema,
  runtimeSettingsSchema,
  secretDescriptorSchema,
  webhookEndpointSchema,
  workflowDefinitionSchema,
  type ProviderConfig,
  type ProviderSecretDescriptor,
  type ProviderSecretName,
  type RuntimeSettings,
  type WebhookEndpoint,
  type WorkflowDefinition
} from "../../../../packages/domain/src/index.js";

export type SettingsStore = {
  listProviderConfigs: () => Promise<ProviderConfig[]>;
  saveProviderConfig: (input: unknown) => Promise<ProviderConfig>;
  getRuntimeSettings: () => Promise<RuntimeSettings>;
  saveRuntimeSettings: (input: unknown) => Promise<RuntimeSettings>;
  listSecretDescriptors: () => Promise<ProviderSecretDescriptor[]>;
  saveSecretDescriptor: (input: unknown) => Promise<ProviderSecretDescriptor>;
  getSecretValue: (name: ProviderSecretName, scope?: ProviderSecretDescriptor["scope"]) => Promise<string | undefined>;
  listWorkflowDefinitions: () => Promise<WorkflowDefinition[]>;
  saveWorkflowDefinition: (input: unknown) => Promise<WorkflowDefinition>;
  listWebhookEndpoints: () => Promise<WebhookEndpoint[]>;
  saveWebhookEndpoint: (input: unknown) => Promise<WebhookEndpoint>;
  reset: () => Promise<void>;
};

const defaultSecretItems: ProviderSecretDescriptor[] = [
  {
    name: "OPENAI_API_KEY",
    scope: "platform",
    status: "missing"
  },
  {
    name: "OPENAI_WEBHOOK_SECRET",
    scope: "platform",
    status: "missing"
  },
  {
    name: "TELNYX_API_KEY",
    scope: "platform",
    status: "missing"
  },
  {
    name: "TELNYX_PUBLIC_KEY",
    scope: "platform",
    status: "missing"
  },
  {
    name: "WEBHOOK_SHARED_SECRET",
    scope: "platform",
    status: "missing"
  }
];

export function createMemorySettingsStore(): SettingsStore {
  const providerItems: ProviderConfig[] = [];
  let runtimeSettings = runtimeSettingsSchema.parse({});
  const secretItems: ProviderSecretDescriptor[] = [...defaultSecretItems];
  const secretValues = new Map<string, string>();
  const workflowItems: WorkflowDefinition[] = [];
  const webhookItems: WebhookEndpoint[] = [];

  return {
    async listProviderConfigs() {
      return providerItems.map((item) => providerConfigSchema.parse(item));
    },
    async saveProviderConfig(input: unknown) {
      const parsed = providerConfigSchema.parse(input);
      const existingIndex = providerItems.findIndex((item) => item.provider === parsed.provider);

      if (existingIndex >= 0) {
        providerItems[existingIndex] = parsed;
      } else {
        providerItems.push(parsed);
      }

      return parsed;
    },
    async getRuntimeSettings() {
      return runtimeSettingsSchema.parse(runtimeSettings);
    },
    async saveRuntimeSettings(input: unknown) {
      runtimeSettings = runtimeSettingsSchema.parse(input);
      return runtimeSettings;
    },
    async listSecretDescriptors() {
      return secretItems.map((item) => secretDescriptorSchema.parse(item));
    },
    async saveSecretDescriptor(input: unknown) {
      const parsed = providerSecretWriteSchema.parse(input);
      const descriptor = secretDescriptorSchema.parse({
        name: parsed.name,
        scope: parsed.scope,
        status: "valid"
      });
      const existingIndex = secretItems.findIndex(
        (item) => item.name === descriptor.name && item.scope === descriptor.scope
      );

      if (existingIndex >= 0) {
        secretItems[existingIndex] = descriptor;
      } else {
        secretItems.push(descriptor);
      }

      secretValues.set(`${descriptor.name}:${descriptor.scope}`, parsed.value);

      return descriptor;
    },
    async getSecretValue(name, scope = "platform") {
      return secretValues.get(`${name}:${scope}`);
    },
    async listWorkflowDefinitions() {
      return workflowItems.map((item) => workflowDefinitionSchema.parse(item));
    },
    async saveWorkflowDefinition(input: unknown) {
      const parsed = workflowDefinitionSchema.parse(input);
      const existingIndex = workflowItems.findIndex((item) => item.id === parsed.id);

      if (existingIndex >= 0) {
        workflowItems[existingIndex] = parsed;
      } else {
        workflowItems.push(parsed);
      }

      return parsed;
    },
    async listWebhookEndpoints() {
      return webhookItems.map((item) => webhookEndpointSchema.parse(item));
    },
    async saveWebhookEndpoint(input: unknown) {
      const parsed = webhookEndpointSchema.parse(input);
      const existingIndex = webhookItems.findIndex((item) => item.id === parsed.id);

      if (existingIndex >= 0) {
        webhookItems[existingIndex] = parsed;
      } else {
        webhookItems.push(parsed);
      }

      return parsed;
    },
    async reset() {
      providerItems.length = 0;
      runtimeSettings = runtimeSettingsSchema.parse({});
      secretItems.length = 0;
      secretValues.clear();
      workflowItems.length = 0;
      webhookItems.length = 0;
      secretItems.push(...defaultSecretItems);
    }
  };
}

export function createPrismaSettingsStore(): SettingsStore {
  const prisma = getPrismaClient();

  return {
    async listProviderConfigs() {
      const items = await prisma.providerConfigRecord.findMany({
        orderBy: {
          updatedAt: "desc"
        }
      });

      return items.map((item) => providerConfigSchema.parse(item.payload));
    },
    async saveProviderConfig(input: unknown) {
      const parsed = providerConfigSchema.parse(input);

      await prisma.providerConfigRecord.upsert({
        where: {
          provider: parsed.provider
        },
        update: {
          payload: parsed
        },
        create: {
          provider: parsed.provider,
          payload: parsed
        }
      });

      return parsed;
    },
    async getRuntimeSettings() {
      const record = await prisma.runtimeSettingsRecord.findUnique({
        where: {
          scope: "platform"
        }
      });

      return runtimeSettingsSchema.parse(record?.payload ?? {});
    },
    async saveRuntimeSettings(input: unknown) {
      const parsed = runtimeSettingsSchema.parse(input);

      await prisma.runtimeSettingsRecord.upsert({
        where: {
          scope: "platform"
        },
        update: {
          payload: parsed
        },
        create: {
          scope: "platform",
          payload: parsed
        }
      });

      return parsed;
    },
    async listSecretDescriptors() {
      const items = await prisma.secretDescriptorRecord.findMany({
        orderBy: [{ name: "asc" }, { scope: "asc" }]
      });
      const seeded = new Map(defaultSecretItems.map((item) => [`${item.name}:${item.scope}`, item]));

      for (const item of items) {
        seeded.set(
          `${item.name}:${item.scope}`,
          secretDescriptorSchema.parse({
            name: item.name,
            scope: item.scope,
            status: item.status
          })
        );
      }

      return [...seeded.values()];
    },
    async saveSecretDescriptor(input: unknown) {
      const parsed = providerSecretWriteSchema.parse(input);
      const descriptor = secretDescriptorSchema.parse({
        name: parsed.name,
        scope: parsed.scope,
        status: "valid"
      });

      await prisma.secretDescriptorRecord.upsert({
        where: {
          name_scope: {
            name: descriptor.name,
            scope: descriptor.scope
          }
        },
        update: {
          status: descriptor.status,
          encryptedValue: parsed.value
        },
        create: {
          name: descriptor.name,
          scope: descriptor.scope,
          status: descriptor.status,
          encryptedValue: parsed.value
        }
      });

      return descriptor;
    },
    async getSecretValue(name, scope = "platform") {
      const record = await prisma.secretDescriptorRecord.findUnique({
        where: {
          name_scope: {
            name,
            scope
          }
        }
      });

      return record?.encryptedValue ?? undefined;
    },
    async listWorkflowDefinitions() {
      const items = await prisma.workflowDefinitionRecord.findMany({
        orderBy: {
          updatedAt: "desc"
        }
      });

      return items.map((item) =>
        workflowDefinitionSchema.parse({
          id: item.id,
          name: item.name,
          scope: item.scope,
          status: item.status,
          trigger: item.trigger,
          actions: item.actions
        })
      );
    },
    async saveWorkflowDefinition(input: unknown) {
      const parsed = workflowDefinitionSchema.parse(input);

      await prisma.workflowDefinitionRecord.upsert({
        where: {
          id: parsed.id
        },
        update: {
          name: parsed.name,
          scope: parsed.scope,
          status: parsed.status,
          trigger: parsed.trigger,
          actions: parsed.actions
        },
        create: {
          id: parsed.id,
          name: parsed.name,
          scope: parsed.scope,
          status: parsed.status,
          trigger: parsed.trigger,
          actions: parsed.actions
        }
      });

      return parsed;
    },
    async listWebhookEndpoints() {
      const items = await prisma.webhookEndpointRecord.findMany({
        orderBy: {
          updatedAt: "desc"
        }
      });

      return items.map((item) =>
        webhookEndpointSchema.parse({
          id: item.id,
          name: item.name,
          url: item.url,
          status: item.status,
          eventTypes: item.eventTypes,
          auth: item.auth
        })
      );
    },
    async saveWebhookEndpoint(input: unknown) {
      const parsed = webhookEndpointSchema.parse(input);

      await prisma.webhookEndpointRecord.upsert({
        where: {
          id: parsed.id
        },
        update: {
          name: parsed.name,
          url: parsed.url,
          status: parsed.status,
          eventTypes: parsed.eventTypes,
          auth: parsed.auth
        },
        create: {
          id: parsed.id,
          name: parsed.name,
          url: parsed.url,
          status: parsed.status,
          eventTypes: parsed.eventTypes,
          auth: parsed.auth
        }
      });

      return parsed;
    },
    async reset() {
      await prisma.providerConfigRecord.deleteMany();
      await prisma.runtimeSettingsRecord.deleteMany();
      await prisma.workflowDefinitionRecord.deleteMany();
      await prisma.webhookEndpointRecord.deleteMany();
      await prisma.secretDescriptorRecord.deleteMany();
    }
  };
}

let defaultSettingsStore: SettingsStore | undefined;

export function getDefaultSettingsStore() {
  if (defaultSettingsStore) {
    return defaultSettingsStore;
  }

  if (process.env.SETTINGS_STORE_DRIVER === "prisma") {
    defaultSettingsStore = createPrismaSettingsStore();
    return defaultSettingsStore;
  }

  defaultSettingsStore = createMemorySettingsStore();
  return defaultSettingsStore;
}

export async function resetSettingsStore() {
  await getDefaultSettingsStore().reset();
}
