import {
  providerConfigSchema,
  providerSecretWriteSchema,
  secretDescriptorSchema,
  type ProviderConfig,
  type ProviderSecretDescriptor
} from "../../../../packages/domain/src/index.js";

const providerItems: ProviderConfig[] = [];
const secretItems: ProviderSecretDescriptor[] = [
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

export function listProviderConfigs() {
  return providerItems.map((item) => providerConfigSchema.parse(item));
}

export function saveProviderConfig(input: unknown) {
  const parsed = providerConfigSchema.parse(input);
  const existingIndex = providerItems.findIndex((item) => item.provider === parsed.provider);

  if (existingIndex >= 0) {
    providerItems[existingIndex] = parsed;
  } else {
    providerItems.push(parsed);
  }

  return parsed;
}

export function listSecretDescriptors() {
  return secretItems.map((item) => secretDescriptorSchema.parse(item));
}

export function saveSecretDescriptor(input: unknown) {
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

  return descriptor;
}

export function resetSettingsStore() {
  providerItems.length = 0;
  secretItems.length = 0;
  secretItems.push(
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
  );
}
