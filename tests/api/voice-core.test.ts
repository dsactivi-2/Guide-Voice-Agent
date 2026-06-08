import { generateKeyPairSync, sign as signMessage } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "../../apps/api/src/index";
import {
  buildRealtimeAgentDefinition,
  buildRealtimeSessionBlueprint
} from "../../apps/voice-gateway/src/openai-realtime-agent";
import { getProviderHealthSnapshot } from "../../apps/voice-gateway/src/config";
import { buildVoiceGateway } from "../../apps/voice-gateway/src/index";
import { runLiveRuntimePreflight } from "../../apps/voice-gateway/src/live-runtime-preflight";
import { lintRuntimeProfileDefinition } from "../../apps/voice-gateway/src/runtime-profile-lint";
import { normalizeTelnyxEvent } from "../../apps/voice-gateway/src/normalize-telnyx-event";
import { buildOpenAiRealtimeClientSecretRequest } from "../../apps/voice-gateway/src/openai-runtime";
import { buildOpenAiSipAcceptPayload } from "../../apps/voice-gateway/src/openai-sip-webhook";
import {
  createMemorySettingsStore,
  resetSettingsStore
} from "../../apps/api/src/store/settings-store";
import { createMemoryCallStore } from "../../apps/api/src/store/call-store";
import { buildEffectiveRuntimeEnv } from "../../apps/api/src/runtime-env";
import { resolveEffectiveRuntimeState } from "../../apps/api/src/runtime-env";
import { processLiveCallStartJob } from "../../apps/workers/src/live-start-call";
import { processTelnyxRuntimeEventJob } from "../../apps/workers/src/telnyx-event-call";
import { startWorkerRuntime } from "../../apps/workers/src/index";
import { parseEnv } from "../../packages/config/src/env";
import {
  providerConfigSchema,
  providerSecretWriteSchema,
  secretDescriptorSchema,
  voiceRuntimeConfigSchema,
  webhookEndpointSchema,
  workflowDefinitionSchema
} from "../../packages/domain/src";

beforeEach(() => {
  resetSettingsStore();
});

function signTelnyxWebhookPayload(payload: string, privateKey: Parameters<typeof signMessage>[2], timestamp: string) {
  return signMessage(null, Buffer.from(`${timestamp}|${payload}`, "utf8"), privateKey).toString("base64");
}

describe("voice core domain schemas", () => {
  it("supports telnyx and openai provider configuration payloads", () => {
    expect(
      providerConfigSchema.parse({
        provider: "telnyx",
        connectionId: "conn_123",
        outboundVoiceProfileId: "ovp_123",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 500,
        concurrentCallLimit: 20
      }).provider
    ).toBe("telnyx");

    expect(
      voiceRuntimeConfigSchema.parse({
        provider: "openai",
        model: "gpt-realtime",
        voice: "alloy",
        transport: "sip",
        language: "de",
        promptVersion: "v1",
        toolNames: ["save_call_outcome", "schedule_callback"]
      }).transport
    ).toBe("sip");

    expect(
      secretDescriptorSchema.parse({
        name: "OPENAI_API_KEY",
        scope: "platform",
        status: "missing"
      }).status
    ).toBe("missing");

    expect(
      workflowDefinitionSchema.parse({
        id: "wf_callback_no_answer",
        name: "Retry no answer",
        scope: "project",
        status: "active",
        trigger: {
          event: "call.no_answer"
        },
        actions: [
          {
            type: "schedule_callback",
            delayMinutes: 30
          }
        ]
      }).actions[0]?.type
    ).toBe("schedule_callback");

    expect(
      webhookEndpointSchema.parse({
        id: "wh_outcomes",
        name: "Outcome Export",
        url: "https://example.com/hooks/outcomes",
        status: "active",
        eventTypes: ["call.completed", "call.dnc"],
        auth: {
          type: "bearer"
        }
      }).auth.type
    ).toBe("bearer");
  });

  it("parses optional telnyx live runtime environment fields", () => {
    const parsed = parseEnv({
      NODE_ENV: "development",
      DATABASE_URL: "https://database.example.com",
      REDIS_URL: "https://redis.example.com",
      OPENAI_API_KEY: "sk-live",
      TELNYX_API_KEY: "KEY_live",
      WEBHOOK_SHARED_SECRET: "webhook-secret",
      TELNYX_CONNECTION_ID: "conn_runtime",
      TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_runtime",
      TELNYX_DEFAULT_CALLER_NUMBER: "+491111111111",
      TEST_TARGET_NUMBER_1: "+491778022488",
      SETTINGS_STORE_DRIVER: "prisma",
      PORT_API: "3001",
      PORT_VOICE_GATEWAY: "3002",
      PORT_WEB: "3000"
    });

    expect(parsed.TELNYX_CONNECTION_ID).toBe("conn_runtime");
    expect(parsed.TELNYX_OUTBOUND_VOICE_PROFILE_ID).toBe("ovp_runtime");
    expect(parsed.TELNYX_DEFAULT_CALLER_NUMBER).toBe("+491111111111");
    expect(parsed.TEST_TARGET_NUMBER_1).toBe("+491778022488");
  });


  it("accepts project-isolated runtime values from the profile file", () => {
    const report = lintRuntimeProfileDefinition({
      sharedEnv: {},
      profileEnv: {
        OPENAI_API_KEY: "op://vault/openai/api-key",
        OPENAI_WEBHOOK_SECRET: "op://vault/openai/webhook-secret",
        TELNYX_API_KEY: "op://vault/telnyx/api-key",
        TELNYX_PUBLIC_KEY: "op://vault/telnyx/public-key",
        TELNYX_CONNECTION_ID: "conn_profile",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_profile",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        VOICE_SALES_PROJECT_ID: "project_profile_runtime",
        OPENAI_PROJECT_ID: "proj_123",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        API_PUBLIC_BASE_URL: "https://voice.example.com",
        TEST_TARGET_NUMBER_1: "+491778022488",
        VOICE_RUNTIME_MODEL: "gpt-4o-realtime-preview",
        VOICE_RUNTIME_VOICE: "marin",
        VOICE_RUNTIME_LANGUAGE: "de",
        VOICE_AGENT_NAME: "Profile Closer",
        VOICE_AGENT_INSTRUCTIONS: "Use profile runtime instructions.",
        VOICE_INITIAL_RESPONSE: "Use the profile runtime greeting."
      }
    });

    expect(report.overall).toBe("PASS");
    expect(report.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "env.runtime.TELNYX_CONNECTION_ID",
          level: "PASS"
        }),
        expect.objectContaining({
          id: "env.runtime.TELNYX_OUTBOUND_VOICE_PROFILE_ID",
          level: "PASS"
        }),
        expect.objectContaining({
          id: "env.runtime.TELNYX_DEFAULT_CALLER_NUMBER",
          level: "PASS"
        }),
        expect.objectContaining({
          id: "env.optional.VOICE_GATEWAY_PUBLIC_BASE_URL",
          level: "PASS"
        }),
        expect.objectContaining({
          id: "env.optional.VOICE_RUNTIME_MODEL",
          level: "PASS"
        }),
        expect.objectContaining({
          id: "env.optional.VOICE_INITIAL_RESPONSE",
          level: "PASS"
        })
      ])
    );
  });

  it("reports missing runtime profile fields before running the live network audit", () => {
    const report = runLiveRuntimePreflight({
      OPENAI_API_KEY: "sk-live",
      TELNYX_API_KEY: "KEY_live"
    });

    expect(report.overall).toBe("FAIL");
    expect(report.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "openai.api-key",
          level: "PASS"
        }),
        expect.objectContaining({
          id: "openai.webhook-secret",
          level: "FAIL"
        }),
        expect.objectContaining({
          id: "telnyx.public-key",
          level: "FAIL"
        }),
        expect.objectContaining({
          id: "openai.project-id",
          level: "WARN"
        }),
        expect.objectContaining({
          id: "openai.runtime-model",
          level: "WARN"
        }),
        expect.objectContaining({
          id: "openai.sideband-initial-response",
          level: "WARN"
        }),
        expect.objectContaining({
          id: "api.public-base-url",
          level: "WARN"
        })
      ])
    );
  });

  it("flags a malformed telnyx api key before carrier validation starts", () => {
    const report = runLiveRuntimePreflight({
      OPENAI_API_KEY: "sk-live",
      OPENAI_WEBHOOK_SECRET: "whsec_live",
      TELNYX_API_KEY: "replace-me",
      TELNYX_PUBLIC_KEY: "public_key_live",
      TELNYX_CONNECTION_ID: "conn_live",
      TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live",
      TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890"
    });

    expect(report.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "telnyx.api-key",
          level: "FAIL",
          message: "TELNYX_API_KEY is not a Telnyx V2 key. Expected a value starting with KEY_."
        })
      ])
    );
    expect(report.overall).toBe("FAIL");
  });
});

describe("voice core api routes", () => {
  it("supports an async settings store driver contract", async () => {
    const store = createMemorySettingsStore();

    await store.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_store_1",
      outboundVoiceProfileId: "ovp_store_1",
      defaultFromNumber: "+491234567890",
      dailySpendLimit: 550,
      concurrentCallLimit: 18
    });

    await store.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "secret"
    });

    expect(await store.listProviderConfigs()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectionId: "conn_store_1"
        })
      ])
    );
    expect(await store.listSecretDescriptors()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "TELNYX_API_KEY",
          status: "valid"
        })
      ])
    );
  });

  it("resolves stored 1Password secret references into the effective runtime env", async () => {
    const store = createMemorySettingsStore();
    await store.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-telnyx/credential"
    });
    await store.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-openai-webhook-secret/password"
    });

    const resolved = await buildEffectiveRuntimeEnv(
      {
        NODE_ENV: "development"
      },
      store,
      {
        resolveSecretReference: async (reference) =>
          reference.includes("telnyx")
            ? "KEY_resolved"
            : reference.includes("openai-webhook-secret")
              ? "whsec_resolved"
              : undefined
      }
    );

    expect(resolved.TELNYX_API_KEY).toBe("KEY_resolved");
    expect(resolved.OPENAI_WEBHOOK_SECRET).toBe("whsec_resolved");
  });

  it("drops unresolved stored 1Password references from the effective runtime env", async () => {
    const store = createMemorySettingsStore();
    await store.saveSecretDescriptor({
      name: "TELNYX_PUBLIC_KEY",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-telnyx/public-key"
    });

    const resolved = await buildEffectiveRuntimeEnv(
      {
        NODE_ENV: "development"
      },
      store,
      {
        resolveSecretReference: async () => undefined
      }
    );

    expect(resolved.TELNYX_PUBLIC_KEY).toBeUndefined();
  });

  it("reports unresolved stored 1Password references in the runtime state", async () => {
    const store = createMemorySettingsStore();
    await store.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-openai-webhook-secret/password"
    });

    const runtimeState = await resolveEffectiveRuntimeState(
      {
        NODE_ENV: "development"
      },
      store,
      {
        resolveSecretReference: async () => undefined
      }
    );

    expect(runtimeState.env.OPENAI_WEBHOOK_SECRET).toBeUndefined();
    expect(runtimeState.runtimeSecrets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_WEBHOOK_SECRET",
          source: "stored_reference_unresolved",
          configured: true,
          resolved: false
        })
      ])
    );

    const snapshot = getProviderHealthSnapshot(runtimeState.env, [], runtimeState.runtimeSecrets);
    expect(snapshot.runtimeSecrets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_WEBHOOK_SECRET",
          source: "stored_reference_unresolved"
        })
      ])
    );
  });

  it("discovers telnyx resources and persists a provider config", async () => {
    const settingsStore = createMemorySettingsStore();
    const app = buildServer({
      settingsStore,
      env: {
        TELNYX_API_KEY: "KEY_live"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.includes("/v2/credential_connections")) {
          return new Response(JSON.stringify({ data: [{ id: "conn_discovered_1" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("/v2/outbound_voice_profiles")) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "ovp_discovered_1",
                  concurrent_call_limit: 7,
                  daily_spend_limit: "42.00"
                }
              ]
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url.includes("/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491234567890" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        return new Response(JSON.stringify({ error: "unexpected_path", url }), {
          status: 500,
          headers: { "content-type": "application/json" }
        });
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/providers/telnyx/discover"
    });

    const providers = await settingsStore.listProviderConfigs();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "ready",
        providerConfig: expect.objectContaining({
          connectionId: "conn_discovered_1",
          outboundVoiceProfileId: "ovp_discovered_1",
          defaultFromNumber: "+491234567890",
          dailySpendLimit: 42,
          concurrentCallLimit: 7
        })
      })
    );
    expect(providers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectionId: "conn_discovered_1",
          outboundVoiceProfileId: "ovp_discovered_1"
        })
      ])
    );
  });

  it("surfaces invalid telnyx credentials during provider discovery", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        TELNYX_API_KEY: "KEY_invalid"
      },
      fetchImpl: async () =>
        new Response(JSON.stringify({ errors: [{ code: "10009", detail: "Authentication failed" }] }), {
          status: 401,
          headers: { "content-type": "application/json" }
        })
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/providers/telnyx/discover"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "invalid_credentials",
        message: "Telnyx rejected the configured API key."
      })
    );
  });

  it("uses a stored telnyx api key for provider discovery when env is empty", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "KEY_stored"
    });
    const app = buildServer({
      settingsStore,
      fetchImpl: async (input, init) => {
        const url = String(input);

        if (url.includes("/v2/credential_connections?page[size]=100")) {
          return new Response(
            JSON.stringify({
              data: [{ id: "conn_stored_1", outbound: { outbound_voice_profile_id: "ovp_stored_1" } }]
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url.includes("/v2/outbound_voice_profiles?page[size]=100")) {
          return new Response(
            JSON.stringify({
              data: [{ id: "ovp_stored_1", concurrent_call_limit: 3, daily_spend_limit: "15.00" }]
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url.includes("/v2/phone_numbers?page[size]=100")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491111111111" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("/v2/verified_numbers?page[size]=100")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        return new Response(JSON.stringify({ error: "unexpected_path", url }), {
          status: 500,
          headers: { "content-type": "application/json" }
        });
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/providers/telnyx/discover"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "ready",
        providerConfig: expect.objectContaining({
          connectionId: "conn_stored_1",
          outboundVoiceProfileId: "ovp_stored_1",
          defaultFromNumber: "+491111111111"
        })
      })
    );
  });

  it("rejects malformed telnyx api keys before provider discovery hits Telnyx", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        TELNYX_API_KEY: "replace-me"
      },
      fetchImpl: async () => {
        throw new Error("telnyx_discovery_should_not_run");
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/providers/telnyx/discover"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "invalid_key_format",
        message: "TELNYX_API_KEY is not a Telnyx V2 key. Expected a value starting with KEY_."
      })
    );
  });

  it("rejects malformed telnyx api keys before provider bootstrap hits Telnyx", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        TELNYX_API_KEY: "replace-me"
      },
      fetchImpl: async () => {
        throw new Error("telnyx_bootstrap_should_not_run");
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/providers/telnyx/bootstrap"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "invalid_key_format",
        message: "TELNYX_API_KEY is not a Telnyx V2 key. Expected a value starting with KEY_."
      })
    );
  });

  it("bootstraps telnyx resources when the account has no connection or voice profile yet", async () => {
    const settingsStore = createMemorySettingsStore();
    const app = buildServer({
      settingsStore,
      env: {
        TELNYX_API_KEY: "KEY_live"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (method === "GET" && url.includes("/v2/credential_connections?page[size]=100")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "GET" && url.includes("/v2/outbound_voice_profiles?page[size]=100")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "GET" && url.includes("/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491234567890" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "GET" && url.includes("/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "POST" && url.endsWith("/v2/credential_connections")) {
          return new Response(JSON.stringify({ data: { id: "conn_bootstrap_1" } }), {
            status: 201,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "POST" && url.endsWith("/v2/outbound_voice_profiles")) {
          return new Response(
            JSON.stringify({
              data: {
                id: "ovp_bootstrap_1",
                concurrent_call_limit: 2,
                daily_spend_limit: "20.00"
              }
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        return new Response(JSON.stringify({ error: "unexpected_path", url, method }), {
          status: 500,
          headers: { "content-type": "application/json" }
        });
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/providers/telnyx/bootstrap"
    });

    const providers = await settingsStore.listProviderConfigs();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "ready",
        createdResources: {
          credentialConnectionId: "conn_bootstrap_1",
          outboundVoiceProfileId: "ovp_bootstrap_1"
        },
        providerConfig: expect.objectContaining({
          connectionId: "conn_bootstrap_1",
          outboundVoiceProfileId: "ovp_bootstrap_1",
          defaultFromNumber: "+491234567890"
        })
      })
    );
    expect(providers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectionId: "conn_bootstrap_1",
          outboundVoiceProfileId: "ovp_bootstrap_1"
        })
      ])
    );
  });

  it("uses a stored telnyx api key for provider bootstrap when env is empty", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "KEY_stored"
    });
    const app = buildServer({
      settingsStore,
      fetchImpl: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (method === "GET" && url.includes("/v2/credential_connections?page[size]=100")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "GET" && url.includes("/v2/outbound_voice_profiles?page[size]=100")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "GET" && url.includes("/v2/phone_numbers?page[size]=100")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+492222222222" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "GET" && url.includes("/v2/verified_numbers?page[size]=100")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "POST" && url.endsWith("/v2/credential_connections")) {
          return new Response(JSON.stringify({ data: { id: "conn_stored_bootstrap_1" } }), {
            status: 201,
            headers: { "content-type": "application/json" }
          });
        }

        if (method === "POST" && url.endsWith("/v2/outbound_voice_profiles")) {
          return new Response(
            JSON.stringify({
              data: {
                id: "ovp_stored_bootstrap_1",
                concurrent_call_limit: 2,
                daily_spend_limit: "20.00"
              }
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        return new Response(JSON.stringify({ error: "unexpected_path", url, method }), {
          status: 500,
          headers: { "content-type": "application/json" }
        });
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/providers/telnyx/bootstrap"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "ready",
        providerConfig: expect.objectContaining({
          connectionId: "conn_stored_bootstrap_1",
          outboundVoiceProfileId: "ovp_stored_bootstrap_1",
          defaultFromNumber: "+492222222222"
        })
      })
    );
  });

  it("exposes provider, secret, workflow, and webhook settings metadata", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore()
    });

    const providerResponse = await app.inject({
      method: "GET",
      url: "/settings/providers"
    });

    const secretResponse = await app.inject({
      method: "GET",
      url: "/settings/secrets"
    });

    const workflowResponse = await app.inject({
      method: "GET",
      url: "/settings/workflows"
    });

    const webhookResponse = await app.inject({
      method: "GET",
      url: "/settings/webhooks"
    });

    expect(providerResponse.statusCode).toBe(200);
    expect(secretResponse.statusCode).toBe(200);
    expect(workflowResponse.statusCode).toBe(200);
    expect(webhookResponse.statusCode).toBe(200);
    expect(providerResponse.json().supportedProviders).toContain("telnyx");
    expect(secretResponse.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_API_KEY"
        })
      ])
    );
    expect(workflowResponse.json().schemas.workflowDefinition.properties.status.enum).toContain(
      "active"
    );
    expect(webhookResponse.json().schemas.webhookEndpoint.properties.auth).toBeDefined();
  });

  it("stores provider, secret, workflow, and webhook settings via the api", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore()
    });

    const providerWrite = await app.inject({
      method: "POST",
      url: "/settings/providers",
      payload: {
        provider: "telnyx",
        connectionId: "conn_live_1",
        outboundVoiceProfileId: "ovp_live_1",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 750,
        concurrentCallLimit: 25
      }
    });

    const secretWrite = await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "sk-live-example"
      }
    });

    const workflowWrite = await app.inject({
      method: "POST",
      url: "/settings/workflows",
      payload: {
        id: "wf_callback_no_answer",
        name: "Retry no answer",
        scope: "project",
        status: "active",
        trigger: {
          event: "call.no_answer"
        },
        actions: [
          {
            type: "schedule_callback",
            delayMinutes: 15
          }
        ]
      }
    });

    const webhookWrite = await app.inject({
      method: "POST",
      url: "/settings/webhooks",
      payload: {
        id: "wh_outcomes",
        name: "Outcome Export",
        url: "https://example.com/hooks/outcomes",
        status: "active",
        eventTypes: ["call.completed", "call.callback_scheduled"],
        auth: {
          type: "bearer"
        }
      }
    });

    const providers = await app.inject({
      method: "GET",
      url: "/settings/providers"
    });

    const secrets = await app.inject({
      method: "GET",
      url: "/settings/secrets"
    });

    const workflows = await app.inject({
      method: "GET",
      url: "/settings/workflows"
    });

    const webhooks = await app.inject({
      method: "GET",
      url: "/settings/webhooks"
    });

    expect(providerWrite.statusCode).toBe(201);
    expect(secretWrite.statusCode).toBe(201);
    expect(workflowWrite.statusCode).toBe(201);
    expect(webhookWrite.statusCode).toBe(201);
    expect(providers.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "telnyx",
          connectionId: "conn_live_1"
        })
      ])
    );
    expect(secrets.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_API_KEY",
          scope: "platform",
          status: "valid"
        })
      ])
    );
    expect(workflows.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "wf_callback_no_answer",
          status: "active"
        })
      ])
    );
    expect(webhooks.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "wh_outcomes",
          status: "active"
        })
      ])
    );
  });

  it("exposes effective secret readiness in settings when a stored 1Password reference cannot resolve", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      resolveSecretReference: async () => undefined
    });

    const secretWrite = await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "op://OpenAI Voice/runtime/openai_api_key"
      }
    });

    const secrets = await app.inject({
      method: "GET",
      url: "/settings/secrets"
    });

    expect(secretWrite.statusCode).toBe(201);
    expect(secrets.statusCode).toBe(200);
    expect(secrets.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_API_KEY",
          scope: "platform",
          status: "invalid"
        })
      ])
    );
    expect(secrets.json().runtimeSecrets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_API_KEY",
          source: "stored_reference_unresolved",
          configured: true,
          resolved: false,
          reference: "op://OpenAI Voice/runtime/openai_api_key"
        })
      ])
    );
  });

  it("resets provider, secret, workflow, and webhook settings via the api", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore()
    });

    await app.inject({
      method: "POST",
      url: "/settings/providers",
      payload: {
        provider: "telnyx",
        connectionId: "conn_reset_1",
        outboundVoiceProfileId: "ovp_reset_1",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 750,
        concurrentCallLimit: 25
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "sk-live-example"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/workflows",
      payload: {
        id: "wf_reset_1",
        name: "Reset me",
        scope: "project",
        status: "active",
        trigger: {
          event: "call.no_answer"
        },
        actions: [
          {
            type: "schedule_callback",
            delayMinutes: 15
          }
        ]
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/webhooks",
      payload: {
        id: "wh_reset_1",
        name: "Reset me",
        url: "https://example.com/hooks/reset",
        status: "active",
        eventTypes: ["call.completed"],
        auth: {
          type: "bearer"
        }
      }
    });

    const resetResponse = await app.inject({
      method: "POST",
      url: "/settings/reset"
    });

    const providers = await app.inject({
      method: "GET",
      url: "/settings/providers"
    });

    const secrets = await app.inject({
      method: "GET",
      url: "/settings/secrets"
    });

    const workflows = await app.inject({
      method: "GET",
      url: "/settings/workflows"
    });

    const webhooks = await app.inject({
      method: "GET",
      url: "/settings/webhooks"
    });

    expect(resetResponse.statusCode).toBe(200);
    expect(providers.json().items).toEqual([]);
    expect(workflows.json().items).toEqual([]);
    expect(webhooks.json().items).toEqual([]);
    expect(secrets.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_API_KEY",
          status: "missing"
        }),
        expect.objectContaining({
          name: "TELNYX_API_KEY",
          status: "missing"
        })
      ])
    );
  });

  it("returns a runtime profile lint report from the settings api", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "voicesales-runtime-profile-"));
    writeFileSync(
      join(tempRoot, ".env"),
      [
        "TELNYX_CONNECTION_ID=conn_runtime_1",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID=ovp_runtime_1",
        "TELNYX_DEFAULT_CALLER_NUMBER=+491234567890",
        "VOICE_SALES_PROJECT_ID=project_runtime_profile",
        "OPENAI_PROJECT_ID=proj_runtime_1",
        "VOICE_GATEWAY_PUBLIC_BASE_URL=https://gateway.example.com",
        "API_PUBLIC_BASE_URL=https://voice.example.com",
        "TEST_TARGET_NUMBER_1=+491778022488",
        "VOICE_RUNTIME_MODEL=gpt-4o-realtime-preview",
        "VOICE_RUNTIME_VOICE=marin",
        "VOICE_RUNTIME_LANGUAGE=de",
        "VOICE_AGENT_NAME=Runtime Profile Closer",
        "VOICE_AGENT_INSTRUCTIONS=Use runtime profile instructions.",
        "VOICE_INITIAL_RESPONSE=Use runtime profile greeting."
      ].join("\n")
    );
    writeFileSync(
      join(tempRoot, ".env.1password.runtime-test"),
      [
        "OPENAI_API_KEY=op://vault/openai/api-key",
        "OPENAI_WEBHOOK_SECRET=op://vault/openai/webhook-secret",
        "TELNYX_API_KEY=op://vault/telnyx/api-key",
        "TELNYX_PUBLIC_KEY=op://vault/telnyx/public-key"
      ].join("\n")
    );

    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      runtimeProfilePaths: {
        sharedEnvFile: join(tempRoot, ".env"),
        resolveProfileEnvFile: (profile) => join(tempRoot, `.env.1password.${profile}`)
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/settings/runtime-profile/lint?profile=runtime-test"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        profile: "runtime-test",
        overall: "PASS",
        checks: expect.arrayContaining([
          expect.objectContaining({
            id: "profile.secret.OPENAI_WEBHOOK_SECRET",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "env.runtime.TELNYX_CONNECTION_ID",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "env.optional.VOICE_RUNTIME_MODEL",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "env.optional.VOICE_INITIAL_RESPONSE",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "env.optional.VOICE_GATEWAY_PUBLIC_BASE_URL",
            level: "PASS"
          })
        ])
      })
    );
  });

  it("syncs a runtime profile into saved provider and secret settings", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "voicesales-runtime-sync-"));
    writeFileSync(
      join(tempRoot, ".env"),
      [
        "TELNYX_CONNECTION_ID=conn_sync_1",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID=ovp_sync_1",
        "TELNYX_DEFAULT_CALLER_NUMBER=+491999999999",
        "VOICE_RUNTIME_MODEL=gpt-4o-realtime-preview",
        "VOICE_RUNTIME_VOICE=marin",
        "VOICE_RUNTIME_LANGUAGE=de",
        "VOICE_AGENT_NAME=Closer Runtime Sync",
        "VOICE_AGENT_INSTRUCTIONS=Use the synced runtime instructions.",
        "VOICE_INITIAL_RESPONSE=Use the synced sideband greeting.",
        "TELNYX_DAILY_SPEND_LIMIT=35",
        "TELNYX_CONCURRENT_CALL_LIMIT=4"
      ].join("\n")
    );
    writeFileSync(
      join(tempRoot, ".env.1password.runtime-sync"),
      [
        "OPENAI_API_KEY=op://vault/openai/api-key",
        "OPENAI_WEBHOOK_SECRET=op://vault/openai/webhook-secret",
        "TELNYX_API_KEY=op://vault/telnyx/api-key",
        "TELNYX_PUBLIC_KEY=op://vault/telnyx/public-key",
        "WEBHOOK_SHARED_SECRET=op://vault/webhooks/shared-secret"
      ].join("\n")
    );

    const settingsStore = createMemorySettingsStore();
    const app = buildServer({
      settingsStore,
      runtimeProfilePaths: {
        sharedEnvFile: join(tempRoot, ".env"),
        resolveProfileEnvFile: (profile) => join(tempRoot, `.env.1password.${profile}`)
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/runtime-profile/sync?profile=runtime-sync"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        profile: "runtime-sync",
        status: "synced",
        syncedSecrets: expect.arrayContaining([
          "OPENAI_API_KEY",
          "OPENAI_WEBHOOK_SECRET",
          "TELNYX_API_KEY",
          "TELNYX_PUBLIC_KEY",
          "WEBHOOK_SHARED_SECRET"
        ]),
        providerConfig: expect.objectContaining({
          connectionId: "conn_sync_1",
          outboundVoiceProfileId: "ovp_sync_1",
          defaultFromNumber: "+491999999999",
          dailySpendLimit: 35,
          concurrentCallLimit: 4
        }),
        runtimeSettings: expect.objectContaining({
          voiceRuntimeModel: "gpt-4o-realtime-preview",
          voiceRuntimeVoice: "marin",
          voiceRuntimeLanguage: "de",
          voiceAgentName: "Closer Runtime Sync",
          voiceAgentInstructions: "Use the synced runtime instructions.",
          voiceInitialResponse: "Use the synced sideband greeting."
        }),
        missingRuntimeFields: []
      })
    );

    expect(await settingsStore.listProviderConfigs()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectionId: "conn_sync_1",
          outboundVoiceProfileId: "ovp_sync_1"
        })
      ])
    );
    expect(await settingsStore.getSecretValue("TELNYX_API_KEY", "platform")).toBe(
      "op://vault/telnyx/api-key"
    );
    expect(await settingsStore.getRuntimeSettings()).toEqual(
      expect.objectContaining({
        voiceRuntimeModel: "gpt-4o-realtime-preview",
        voiceRuntimeVoice: "marin",
        voiceRuntimeLanguage: "de",
        voiceAgentName: "Closer Runtime Sync",
        voiceAgentInstructions: "Use the synced runtime instructions.",
        voiceInitialResponse: "Use the synced sideband greeting."
      })
    );
  });

  it("exports the current control-plane runtime profile back into the selected profile file", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "voicesales-runtime-export-"));
    writeFileSync(join(tempRoot, ".env"), "DATABASE_URL=postgres://example\n");
    writeFileSync(join(tempRoot, ".env.1password.runtime-export"), "EXISTING_KEY=keep-me\n");

    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_export_1",
      outboundVoiceProfileId: "ovp_export_1",
      defaultFromNumber: "+491555000111",
      dailySpendLimit: 40,
      concurrentCallLimit: 3
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "op://vault/openai/api-key"
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "op://vault/openai/webhook-secret"
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "op://vault/telnyx/api-key"
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_PUBLIC_KEY",
      scope: "platform",
      value: "op://vault/telnyx/public-key"
    });
    await settingsStore.saveSecretDescriptor({
      name: "WEBHOOK_SHARED_SECRET",
      scope: "platform",
      value: "literal-webhook-secret"
    });
    await settingsStore.saveRuntimeSettings({
      defaultProjectId: "project_runtime_export",
      openAiProjectId: "proj_runtime_export",
      apiPublicBaseUrl: "https://api.export.example.com",
      voiceGatewayPublicBaseUrl: "https://gateway.export.example.com",
      testTargetNumber1: "+491778022488",
      testTargetNumber2: "+491778022489",
      voiceRuntimeModel: "gpt-4o-realtime-preview",
      voiceRuntimeVoice: "marin",
      voiceRuntimeLanguage: "de",
      voiceAgentName: "Closer Runtime Export",
      voiceAgentInstructions: "Use the exported runtime instructions.",
      voiceInitialResponse: "Use the exported runtime greeting."
    });

    const app = buildServer({
      settingsStore,
      runtimeProfilePaths: {
        sharedEnvFile: join(tempRoot, ".env"),
        resolveProfileEnvFile: (profile) => join(tempRoot, `.env.1password.${profile}`)
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/settings/runtime-profile/export?profile=runtime-export"
    });

    const exportedProfile = readFileSync(join(tempRoot, ".env.1password.runtime-export"), "utf8");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        profile: "runtime-export",
        status: "exported",
        exportedSecrets: expect.arrayContaining([
          "OPENAI_API_KEY",
          "OPENAI_WEBHOOK_SECRET",
          "TELNYX_API_KEY",
          "TELNYX_PUBLIC_KEY"
        ]),
        skippedSecrets: expect.arrayContaining(["WEBHOOK_SHARED_SECRET"]),
        exportedRuntimeFields: expect.arrayContaining([
          "TELNYX_CONNECTION_ID",
          "TELNYX_OUTBOUND_VOICE_PROFILE_ID",
          "TELNYX_DEFAULT_CALLER_NUMBER",
          "VOICE_SALES_PROJECT_ID",
          "OPENAI_PROJECT_ID",
          "VOICE_RUNTIME_MODEL",
          "VOICE_AGENT_NAME"
        ]),
        missingRuntimeFields: []
      })
    );
    expect(exportedProfile).toContain("EXISTING_KEY=keep-me");
    expect(exportedProfile).toContain("OPENAI_API_KEY=op://vault/openai/api-key");
    expect(exportedProfile).toContain("OPENAI_WEBHOOK_SECRET=op://vault/openai/webhook-secret");
    expect(exportedProfile).toContain("TELNYX_API_KEY=op://vault/telnyx/api-key");
    expect(exportedProfile).toContain("TELNYX_PUBLIC_KEY=op://vault/telnyx/public-key");
    expect(exportedProfile).toContain("TELNYX_CONNECTION_ID=conn_export_1");
    expect(exportedProfile).toContain("TELNYX_OUTBOUND_VOICE_PROFILE_ID=ovp_export_1");
    expect(exportedProfile).toContain("TELNYX_DEFAULT_CALLER_NUMBER=+491555000111");
    expect(exportedProfile).toContain("VOICE_SALES_PROJECT_ID=project_runtime_export");
    expect(exportedProfile).toContain("OPENAI_PROJECT_ID=proj_runtime_export");
    expect(exportedProfile).toContain("VOICE_AGENT_NAME=Closer Runtime Export");
    expect(exportedProfile).not.toContain("WEBHOOK_SHARED_SECRET=literal-webhook-secret");
  });

  it("auto-syncs the configured runtime profile when the api server starts", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "voicesales-runtime-autosync-"));
    writeFileSync(
      join(tempRoot, ".env"),
      [
        "TELNYX_CONNECTION_ID=conn_auto_1",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID=ovp_auto_1",
        "TELNYX_DEFAULT_CALLER_NUMBER=+491123123123"
      ].join("\n")
    );
    writeFileSync(
      join(tempRoot, ".env.1password.auto-sync"),
      [
        "OPENAI_API_KEY=op://vault/openai/api-key",
        "TELNYX_API_KEY=op://vault/telnyx/api-key"
      ].join("\n")
    );

    const settingsStore = createMemorySettingsStore();
    const app = buildServer({
      settingsStore,
      env: {
        RUNTIME_PROFILE_SYNC_NAME: "auto-sync"
      },
      runtimeProfilePaths: {
        sharedEnvFile: join(tempRoot, ".env"),
        resolveProfileEnvFile: (profile) => join(tempRoot, `.env.1password.${profile}`)
      }
    });

    await app.ready();

    expect(await settingsStore.listProviderConfigs()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectionId: "conn_auto_1",
          outboundVoiceProfileId: "ovp_auto_1",
          defaultFromNumber: "+491123123123"
        })
      ])
    );
    expect(await settingsStore.getSecretValue("OPENAI_API_KEY", "platform")).toBe(
      "op://vault/openai/api-key"
    );
    expect(await settingsStore.getSecretValue("TELNYX_API_KEY", "platform")).toBe(
      "op://vault/telnyx/api-key"
    );
  });

  it("auto-syncs the configured runtime profile when the voice gateway starts", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "voicesales-gateway-autosync-"));
    writeFileSync(
      join(tempRoot, ".env"),
      [
        "TELNYX_CONNECTION_ID=conn_gateway_1",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID=ovp_gateway_1",
        "TELNYX_DEFAULT_CALLER_NUMBER=+491555555555",
        "VOICE_GATEWAY_PUBLIC_BASE_URL=https://gateway.example.com",
        "VOICE_RUNTIME_MODEL=gpt-4o-realtime-preview",
        "VOICE_RUNTIME_VOICE=marin",
        "VOICE_RUNTIME_LANGUAGE=de",
        "VOICE_AGENT_NAME=Gateway Runtime Closer",
        "VOICE_AGENT_INSTRUCTIONS=Use gateway runtime instructions.",
        "VOICE_INITIAL_RESPONSE=Use gateway runtime greeting."
      ].join("\n")
    );
    writeFileSync(
      join(tempRoot, ".env.1password.gateway-sync"),
      [
        "OPENAI_API_KEY=op://vault/openai/api-key",
        "TELNYX_API_KEY=op://vault/telnyx/api-key"
      ].join("\n")
    );

    const settingsStore = createMemorySettingsStore();
    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-runtime",
        OPENAI_PROJECT_ID: "proj_gateway",
        TELNYX_API_KEY: "KEY_runtime",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000",
        RUNTIME_PROFILE_SYNC_NAME: "gateway-sync"
      },
      runtimeProfilePaths: {
        sharedEnvFile: join(tempRoot, ".env"),
        resolveProfileEnvFile: (profile) => join(tempRoot, `.env.1password.${profile}`)
      }
    });

    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/provider-health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        publicRouting: expect.objectContaining({
          openAiWebhookEventUrl: "https://gateway.example.com/webhooks/openai/realtime",
          openAiSipUri: "sip:proj_gateway@sip.api.openai.com;transport=tls"
        }),
        providers: expect.arrayContaining([
          expect.objectContaining({
            provider: "telnyx",
            liveRuntimeReady: true,
            runtimeConfig: expect.objectContaining({
              connectionId: "conn_gateway_1",
              outboundVoiceProfileId: "ovp_gateway_1",
              defaultFromNumber: "+491555555555"
            })
          }),
          expect.objectContaining({
            provider: "openai",
            webhookEndpointUrl: "https://gateway.example.com/webhooks/openai/realtime",
            runtimeConfig: expect.objectContaining({
              projectId: "proj_gateway",
              model: "gpt-4o-realtime-preview",
              voice: "marin",
              language: "de",
              agentName: "Gateway Runtime Closer",
              hasExplicitInstructions: true,
              hasExplicitInitialResponse: true
            })
          })
        ])
      })
    );
    expect(await settingsStore.getSecretValue("OPENAI_API_KEY", "platform")).toBe(
      "op://vault/openai/api-key"
    );
  });

  it("auto-syncs the configured runtime profile before the worker runtime exits early in memory mode", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "voicesales-worker-autosync-"));
    writeFileSync(
      join(tempRoot, ".env"),
      [
        "TELNYX_CONNECTION_ID=conn_worker_1",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID=ovp_worker_1",
        "TELNYX_DEFAULT_CALLER_NUMBER=+491566666666"
      ].join("\n")
    );
    writeFileSync(
      join(tempRoot, ".env.1password.worker-sync"),
      [
        "OPENAI_API_KEY=op://vault/openai/api-key",
        "TELNYX_API_KEY=op://vault/telnyx/api-key"
      ].join("\n")
    );

    const settingsStore = createMemorySettingsStore();
    const callStore = createMemoryCallStore();

    const runtime = await startWorkerRuntime({
      settingsStore,
      callStore,
      env: {
        CALL_RUNTIME_DRIVER: "memory",
        RUNTIME_PROFILE_SYNC_NAME: "worker-sync"
      },
      runtimeProfilePaths: {
        sharedEnvFile: join(tempRoot, ".env"),
        resolveProfileEnvFile: (profile) => join(tempRoot, `.env.1password.${profile}`)
      }
    });

    expect(runtime).toBeNull();
    expect(await settingsStore.listProviderConfigs()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectionId: "conn_worker_1",
          outboundVoiceProfileId: "ovp_worker_1",
          defaultFromNumber: "+491566666666"
        })
      ])
    );
    expect(await settingsStore.getSecretValue("OPENAI_API_KEY", "platform")).toBe(
      "op://vault/openai/api-key"
    );
  });

  it("returns a live runtime audit from settings using the saved telnyx provider config", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_saved_runtime",
      outboundVoiceProfileId: "ovp_saved_runtime",
      defaultFromNumber: "+491234567890",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });

    const app = buildServer({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        VOICE_SALES_PROJECT_ID: "project_audit_runtime",
        OPENAI_PROJECT_ID: "proj_live",
        VOICE_RUNTIME_MODEL: "gpt-4o-realtime-preview",
        VOICE_RUNTIME_VOICE: "marin",
        VOICE_RUNTIME_LANGUAGE: "de",
        VOICE_AGENT_NAME: "Audit Closer",
        VOICE_AGENT_INSTRUCTIONS: "Use the audit runtime instructions.",
        VOICE_INITIAL_RESPONSE: "Use the audit runtime greeting.",
        API_PUBLIC_BASE_URL: "https://voice.example.com",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);

        if (url.includes("api.telnyx.com/v2/credential_connections/conn_saved_runtime")) {
          return new Response(JSON.stringify({ data: { id: "conn_saved_runtime" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_saved_runtime")) {
          return new Response(JSON.stringify({ data: { id: "ovp_saved_runtime" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491234567890" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url === "https://api.openai.com/v1/realtime/client_secrets") {
          expect(JSON.parse(String(init?.body))).toEqual(
            expect.objectContaining({
              session: expect.objectContaining({
                model: "gpt-4o-realtime-preview",
                instructions: "Use the audit runtime instructions.",
                audio: {
                  output: {
                    voice: "marin"
                  }
                }
              })
            })
          );
          return new Response(
            JSON.stringify({
              client_secret: {
                value: "ek_demo",
                expires_at: 1_717_171_717
              },
              type: "realtime"
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        throw new Error(`unexpected_fetch:${url}`);
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/settings/live-runtime/audit"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "PASS",
        checks: expect.arrayContaining([
          expect.objectContaining({
            id: "openai.runtime-defaults",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "telnyx.webhook-override-url",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "telnyx.runtime-env",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "telnyx.provider-validation",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "openai.realtime-validation",
            level: "PASS",
            details: expect.objectContaining({
              projectId: "project_audit_runtime",
              agentName: "Audit Closer"
            })
          })
        ])
      })
    );
  });

  it("returns a live runtime audit from settings using saved secret values when env secrets are absent", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_saved_secrets",
      outboundVoiceProfileId: "ovp_saved_secrets",
      defaultFromNumber: "+491244444444",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "whsec_saved"
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "KEY_saved"
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_PUBLIC_KEY",
      scope: "platform",
      value: "public_key_saved"
    });

    const app = buildServer({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_PROJECT_ID: "proj_live",
        VOICE_RUNTIME_MODEL: "gpt-4o-realtime-preview",
        VOICE_RUNTIME_VOICE: "marin",
        VOICE_RUNTIME_LANGUAGE: "de",
        VOICE_AGENT_NAME: "Saved Secret Closer",
        VOICE_AGENT_INSTRUCTIONS: "Use the saved secret runtime instructions.",
        VOICE_INITIAL_RESPONSE: "Use the saved secret runtime greeting.",
        API_PUBLIC_BASE_URL: "https://voice.example.com",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);

        if (url.includes("api.telnyx.com/v2/credential_connections/conn_saved_secrets")) {
          return new Response(JSON.stringify({ data: { id: "conn_saved_secrets" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_saved_secrets")) {
          return new Response(JSON.stringify({ data: { id: "ovp_saved_secrets" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491244444444" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url === "https://api.openai.com/v1/realtime/client_secrets") {
          return new Response(
            JSON.stringify({
              client_secret: {
                value: "ek_demo",
                expires_at: 1_717_171_717
              },
              type: "realtime"
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        throw new Error(`unexpected_fetch:${url}`);
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/settings/live-runtime/audit"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "PASS",
        checks: expect.arrayContaining([
          expect.objectContaining({
            id: "openai.runtime-defaults",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "telnyx.webhook-override-url",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "control-plane.telnyx-key",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "control-plane.telnyx-public-key",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "openai.webhook-secret",
            level: "PASS"
          })
        ])
      })
    );
  });

  it("returns a public routing manifest from settings using env and saved provider data", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_manifest_1",
      outboundVoiceProfileId: "ovp_manifest_1",
      defaultFromNumber: "+491288888888",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });

    const app = buildServer({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_manifest",
        API_PUBLIC_BASE_URL: "https://api.example.com",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/settings/live-runtime/manifest"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "ready",
        openAi: expect.objectContaining({
          projectId: "proj_manifest",
          sipUri: "sip:proj_manifest@sip.api.openai.com;transport=tls",
          webhookEventUrl: "https://gateway.example.com/webhooks/openai/realtime",
          webhookSecretConfigured: true
        }),
        telnyx: expect.objectContaining({
          eventsWebhookUrl: "https://api.example.com/calls/events/telnyx",
          connectionId: "conn_manifest_1",
          outboundVoiceProfileId: "ovp_manifest_1",
          defaultCallerNumber: "+491288888888"
        })
      })
    );
  });

  it("uses saved runtime settings for the public routing manifest when env values are absent", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_runtime_settings_1",
      outboundVoiceProfileId: "ovp_runtime_settings_1",
      defaultFromNumber: "+491255555555",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });
    await settingsStore.saveRuntimeSettings({
      openAiProjectId: "proj_saved_runtime",
      apiPublicBaseUrl: "https://api.saved.example.com",
      voiceGatewayPublicBaseUrl: "https://gateway.saved.example.com",
      testTargetNumber1: "+491700000001",
      testTargetNumber2: "+491700000002"
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "whsec_saved_runtime"
    });

    const app = buildServer({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/settings/live-runtime/manifest"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "ready",
        openAi: expect.objectContaining({
          projectId: "proj_saved_runtime",
          sipUri: "sip:proj_saved_runtime@sip.api.openai.com;transport=tls",
          webhookEventUrl: "https://gateway.saved.example.com/webhooks/openai/realtime",
          webhookSecretConfigured: true
        }),
        telnyx: expect.objectContaining({
          eventsWebhookUrl: "https://api.saved.example.com/calls/events/telnyx",
          connectionId: "conn_runtime_settings_1",
          outboundVoiceProfileId: "ovp_runtime_settings_1",
          defaultCallerNumber: "+491255555555"
        }),
        missing: []
      })
    );
  });

  it("returns a public reachability audit from settings", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_public_audit_1",
      outboundVoiceProfileId: "ovp_public_audit_1",
      defaultFromNumber: "+491299999999",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });

    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);

      if (
        url === "https://gateway.example.com/webhooks/openai/realtime" ||
        url === "https://api.example.com/calls/events/telnyx"
      ) {
        return new Response(JSON.stringify({ status: "ready" }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }

      throw new Error(`unexpected_fetch:${url}`);
    };

    const app = buildServer({
      settingsStore,
      fetchImpl,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_public_audit",
        API_PUBLIC_BASE_URL: "https://api.example.com",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/settings/live-runtime/public-audit"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "PASS",
        checks: expect.arrayContaining([
          expect.objectContaining({
            id: "routing.openai-webhook-reachability",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "routing.telnyx-events-webhook-reachability",
            level: "PASS"
          })
        ])
      })
    );
  });

  it("creates and lists a persisted dry-run call from the test console flow", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore()
    });

    await app.inject({
      method: "POST",
      url: "/settings/providers",
      payload: {
        provider: "telnyx",
        connectionId: "conn_call_1",
        outboundVoiceProfileId: "ovp_call_1",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 750,
        concurrentCallLimit: 25
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "sk-live-example"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "TELNYX_API_KEY",
        scope: "platform",
        value: "telnyx-live-example"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/workflows",
      payload: {
        id: "wf_call_1",
        name: "Callback no answer",
        scope: "project",
        status: "active",
        trigger: {
          event: "call.no_answer"
        },
        actions: [
          {
            type: "schedule_callback",
            delayMinutes: 15
          }
        ]
      }
    });

    const created = await app.inject({
      method: "POST",
      url: "/calls/test-console",
      payload: {
        projectId: "project_alpha",
        targetNumber: "+491701234567",
        leadId: "lead_alpha",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        desiredOutcome: "interested"
      }
    });

    const listed = await app.inject({
      method: "GET",
      url: "/calls"
    });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual(
      expect.objectContaining({
        status: "completed",
        outcome: "interested",
        provider: "telnyx"
      })
    );
    expect(created.json().events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventType: "call_session.created"
        }),
        expect.objectContaining({
          eventType: "call_session.completed"
        })
      ])
    );
    expect(listed.statusCode).toBe(200);
    expect(listed.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_alpha",
          targetNumber: "+491701234567",
          outcome: "interested"
        })
      ])
    );
  });

  it("dispatches test-console calls through the injected runtime dispatcher", async () => {
    let dispatched = false;
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      callDispatch: {
        driver: "memory",
        async dispatchDryRunCall(input) {
          dispatched = true;
          return {
            id: "call_dispatched_1",
            projectId: input.projectId,
            leadId: input.leadId,
            provider: "telnyx",
            agentName: input.agentName,
            targetNumber: input.targetNumber,
            fromNumber: input.fromNumber,
            status: "completed",
            outcome: input.desiredOutcome,
            workflowIds: input.workflowIds,
            createdAt: "2026-06-08T00:00:00.000Z",
            updatedAt: "2026-06-08T00:00:00.000Z",
            events: [
              {
                provider: "telnyx",
                eventId: "evt_dispatched_1",
                externalEventType: "call.initiated",
                eventType: "call_session.created",
                occurredAt: "2026-06-08T00:00:00.000Z",
                callSessionId: "call_session_dispatched_1",
                from: input.fromNumber,
                to: input.targetNumber
              }
            ]
          };
        },
        async dispatchLiveCallStart() {
          throw new Error("not_used");
        },
        async dispatchTelnyxRuntimeEvent() {
          throw new Error("not_used");
        },
        async close() {}
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/providers",
      payload: {
        provider: "telnyx",
        connectionId: "conn_dispatch_1",
        outboundVoiceProfileId: "ovp_dispatch_1",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 750,
        concurrentCallLimit: 25
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "sk-live-example"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "TELNYX_API_KEY",
        scope: "platform",
        value: "telnyx-live-example"
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/test-console",
      payload: {
        projectId: "project_dispatch",
        targetNumber: "+491701234570",
        leadId: "lead_dispatch",
        agentName: "Closer Dispatch",
        instructions: "Dispatch the call.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        desiredOutcome: "interested"
      }
    });

    expect(dispatched).toBe(true);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(
      expect.objectContaining({
        id: "call_dispatched_1",
        projectId: "project_dispatch",
        targetNumber: "+491701234570"
      })
    );
  });

  it("rejects test-console calls when required provider secrets are only unresolved references", async () => {
    const settingsStore = createMemorySettingsStore();
    const app = buildServer({
      settingsStore,
      resolveSecretReference: async () => undefined
    });

    await app.inject({
      method: "POST",
      url: "/settings/providers",
      payload: {
        provider: "telnyx",
        connectionId: "conn_unresolved_1",
        outboundVoiceProfileId: "ovp_unresolved_1",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 750,
        concurrentCallLimit: 25
      }
    });

    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-openai/api-key"
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-telnyx/credential"
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/test-console",
      payload: {
        projectId: "project_unresolved",
        targetNumber: "+491701234571",
        leadId: "lead_unresolved",
        agentName: "Closer Unresolved",
        instructions: "Should fail before the dry-run dispatch starts.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        desiredOutcome: "interested"
      }
    });

    expect(response.statusCode).toBe(412);
    expect(response.json()).toEqual({
      error: "test_console_not_ready",
      message: "required_provider_secrets_missing"
    });
  });

  it("dispatches live-start calls through the injected runtime dispatcher instead of dialing in-request", async () => {
    let dispatched = false;
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_live",
        API_PUBLIC_BASE_URL: "https://voice.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        TELNYX_CONNECTION_ID: "conn_live_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);

        if (url.includes("api.telnyx.com/v2/credential_connections/conn_live_1")) {
          return new Response(JSON.stringify({ data: { id: "conn_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_live_1")) {
          return new Response(JSON.stringify({ data: { id: "ovp_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491234567890" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url === "https://api.openai.com/v1/realtime/client_secrets") {
          return new Response(
            JSON.stringify({
              client_secret: {
                value: "ek_demo",
                expires_at: 1_717_171_717
              },
              type: "realtime"
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url === "https://api.telnyx.com/v2/calls") {
          throw new Error("live_start_should_not_dial_in_request");
        }

        throw new Error(`unexpected_fetch:${url}`);
      },
      callDispatch: {
        driver: "memory",
        async dispatchDryRunCall() {
          throw new Error("not_used");
        },
        async dispatchLiveCallStart(input) {
          dispatched = true;
          expect(input.connectionId).toBe("conn_live_1");
          expect(input.fromNumber).toBe("+491234567890");
          expect(input.targetNumber).toBe("+491778022488");
          expect(input.instructions).toBe("Start a real call.");
          expect(input.runtimeConfig).toEqual(
            expect.objectContaining({
              model: "gpt-realtime",
              voice: "alloy"
            })
          );
          return {
            jobId: "job_live_1"
          };
        },
        async dispatchTelnyxRuntimeEvent() {
          throw new Error("not_used");
        },
        async close() {}
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/live-start",
      payload: {
        projectId: "project_live",
        leadId: "lead_live",
        targetNumber: "+491778022488",
        agentName: "Closer Live",
        instructions: "Start a real call.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        }
      }
    });

    expect(dispatched).toBe(true);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(
      expect.objectContaining({
        job: expect.objectContaining({
          jobId: "job_live_1"
        }),
        call: expect.objectContaining({
          status: "queued",
          outcome: "unknown",
          targetNumber: "+491778022488",
          events: []
        }),
        session: expect.objectContaining({
          status: "queued"
        }),
        attempt: expect.objectContaining({
          status: "queued",
          events: []
        })
      })
    );
  });

  it("resolves a stored telnyx api key reference for the memory live-start dispatch path", async () => {
    const settingsStore = createMemorySettingsStore();
    const app = buildServer({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_live",
        API_PUBLIC_BASE_URL: "https://voice.example.com",
        TELNYX_PUBLIC_KEY: "public_key_live",
        TELNYX_CONNECTION_ID: "conn_live_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      resolveSecretReference: async (reference) =>
        reference.includes("voice-sales-os-telnyx") ? "KEY_live" : undefined,
      fetchImpl: async (input, init) => {
        const url = String(input);

        if (url.includes("api.telnyx.com/v2/credential_connections/conn_live_1")) {
          return new Response(JSON.stringify({ data: { id: "conn_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_live_1")) {
          return new Response(JSON.stringify({ data: { id: "ovp_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491234567890" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url === "https://api.openai.com/v1/realtime/client_secrets") {
          return new Response(
            JSON.stringify({
              client_secret: {
                value: "ek_demo",
                expires_at: 1_717_171_717
              },
              type: "realtime"
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url === "https://api.telnyx.com/v2/calls") {
          expect(JSON.parse(String(init?.body ?? "{}"))).toEqual(
            expect.objectContaining({
              connection_id: "conn_live_1",
              from: "+491234567890",
              to: "+491778022489"
            })
          );
          return new Response(
            JSON.stringify({
              data: {
                call_control_id: "call_control_resolved_1",
                call_leg_id: "call_leg_resolved_1",
                call_session_id: "call_session_resolved_1",
                command_id: "cmd_resolved_1"
              }
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        throw new Error(`unexpected_fetch:${url}`);
      }
    });

    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-telnyx/credential"
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/live-start",
      payload: {
        projectId: "project_resolved",
        leadId: "lead_resolved",
        targetNumber: "+491778022489",
        agentName: "Closer Resolved",
        instructions: "Start the live call with a resolved key.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        }
      }
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(
      expect.objectContaining({
        call: expect.objectContaining({
          projectId: "project_resolved",
          targetNumber: "+491778022489",
          status: "queued"
        }),
        session: expect.objectContaining({
          status: "queued"
        }),
        attempt: expect.objectContaining({
          status: "queued"
        })
      })
    );

    const listed = await app.inject({
      method: "GET",
      url: "/calls"
    });

    expect(listed.statusCode).toBe(200);
    expect(listed.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_resolved",
          targetNumber: "+491778022489",
          events: [
            expect.objectContaining({
              callSessionId: "call_session_resolved_1",
              eventType: "call_session.created"
            })
          ]
        })
      ])
    );
  });

  it("applies callback and dnc workflow actions during dry-run execution", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore()
    });

    await app.inject({
      method: "POST",
      url: "/settings/providers",
      payload: {
        provider: "telnyx",
        connectionId: "conn_workflow_1",
        outboundVoiceProfileId: "ovp_workflow_1",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 750,
        concurrentCallLimit: 25
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "sk-live-example"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "TELNYX_API_KEY",
        scope: "platform",
        value: "telnyx-live-example"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/workflows",
      payload: {
        id: "wf_callback_action",
        name: "Callback after no answer",
        scope: "project",
        status: "active",
        trigger: {
          event: "call.no_answer"
        },
        actions: [
          {
            type: "schedule_callback",
            delayMinutes: 15
          },
          {
            type: "set_lead_status",
            status: "callback"
          }
        ]
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/workflows",
      payload: {
        id: "wf_dnc_action",
        name: "Mark DNC",
        scope: "project",
        status: "active",
        trigger: {
          event: "call.dnc"
        },
        actions: [
          {
            type: "mark_dnc"
          },
          {
            type: "set_lead_status",
            status: "dnc"
          }
        ]
      }
    });

    const noAnswer = await app.inject({
      method: "POST",
      url: "/calls/test-console",
      payload: {
        projectId: "project_alpha",
        targetNumber: "+491701234568",
        leadId: "lead_callback",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        desiredOutcome: "no_answer"
      }
    });

    const dnc = await app.inject({
      method: "POST",
      url: "/calls/test-console",
      payload: {
        projectId: "project_alpha",
        targetNumber: "+491701234569",
        leadId: "lead_dnc",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        desiredOutcome: "dnc"
      }
    });

    expect(noAnswer.statusCode).toBe(201);
    expect(noAnswer.json()).toEqual(
      expect.objectContaining({
        outcome: "no_answer",
        leadStatus: "callback"
      })
    );
    expect(noAnswer.json().scheduledCallbackAt).toBeTruthy();

    expect(dnc.statusCode).toBe(201);
    expect(dnc.json()).toEqual(
      expect.objectContaining({
        outcome: "dnc",
        leadStatus: "dnc"
      })
    );
  });

  it("persists session and attempt records for a dry-run call", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore()
    });

    await app.inject({
      method: "POST",
      url: "/settings/providers",
      payload: {
        provider: "telnyx",
        connectionId: "conn_session_1",
        outboundVoiceProfileId: "ovp_session_1",
        defaultFromNumber: "+491234567890",
        dailySpendLimit: 750,
        concurrentCallLimit: 25
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "sk-live-example"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "TELNYX_API_KEY",
        scope: "platform",
        value: "telnyx-live-example"
      }
    });

    const created = await app.inject({
      method: "POST",
      url: "/calls/test-console",
      payload: {
        projectId: "project_session",
        targetNumber: "+491701234580",
        leadId: "lead_session",
        agentName: "Closer Session",
        instructions: "Persist a session and attempt.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        desiredOutcome: "interested"
      }
    });

    const sessions = await app.inject({
      method: "GET",
      url: "/calls/sessions"
    });

    const attempts = await app.inject({
      method: "GET",
      url: "/calls/attempts"
    });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual(
      expect.objectContaining({
        callSessionRecordId: expect.any(String),
        callAttemptRecordId: expect.any(String),
        outcome: "interested"
      })
    );
    expect(sessions.statusCode).toBe(200);
    expect(sessions.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_session",
          targetNumber: "+491701234580",
          attemptCount: 1,
          latestOutcome: "interested"
        })
      ])
    );
    expect(attempts.statusCode).toBe(200);
    expect(attempts.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_session",
          targetNumber: "+491701234580",
          attemptNumber: 1,
          outcome: "interested"
        })
      ])
    );
  });

  it("persists signed telnyx runtime events into sessions and final call records", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const publicKeyPem = publicKey.export({
      type: "spki",
      format: "pem"
    }).toString();
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: publicKeyPem,
        VOICE_SALES_PROJECT_ID: "project_runtime_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const initiatedPayload = JSON.stringify({
      data: {
        id: "evt_live_1",
        occurred_at: "2026-06-08T10:00:00.000Z",
        event_type: "call.initiated",
        payload: {
          call_control_id: "call_live_1",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });
    const answeredPayload = JSON.stringify({
      data: {
        id: "evt_live_2",
        occurred_at: "2026-06-08T10:00:05.000Z",
        event_type: "call.answered",
        payload: {
          call_control_id: "call_live_1",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });
    const completedPayload = JSON.stringify({
      data: {
        id: "evt_live_3",
        occurred_at: "2026-06-08T10:00:20.000Z",
        event_type: "call.hangup",
        payload: {
          call_control_id: "call_live_1",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });
    const initiatedTimestamp = String(Math.floor(Date.now() / 1000));
    const answeredTimestamp = String(Math.floor(Date.now() / 1000));
    const completedTimestamp = String(Math.floor(Date.now() / 1000));

    const initiated = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload: initiatedPayload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": initiatedTimestamp,
        "telnyx-signature-ed25519": signTelnyxWebhookPayload(
          initiatedPayload,
          privateKey,
          initiatedTimestamp
        )
      }
    });

    const answered = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload: answeredPayload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": answeredTimestamp,
        "telnyx-signature-ed25519": signTelnyxWebhookPayload(
          answeredPayload,
          privateKey,
          answeredTimestamp
        )
      }
    });

    const completed = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload: completedPayload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": completedTimestamp,
        "telnyx-signature-ed25519": signTelnyxWebhookPayload(
          completedPayload,
          privateKey,
          completedTimestamp
        )
      }
    });

    const sessions = await app.inject({
      method: "GET",
      url: "/calls/sessions"
    });

    const attempts = await app.inject({
      method: "GET",
      url: "/calls/attempts"
    });

    const calls = await app.inject({
      method: "GET",
      url: "/calls"
    });

    expect(initiated.statusCode).toBe(202);
    expect(answered.statusCode).toBe(202);
    expect(completed.statusCode).toBe(202);
    expect(initiated.json()).toEqual(
      expect.objectContaining({
        normalized: expect.objectContaining({
          eventId: "evt_live_1"
        }),
        job: expect.objectContaining({
          jobId: "memory:evt_live_1"
        })
      })
    );
    expect(sessions.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_runtime_live",
          providerCallSessionId: "call_live_1",
          status: "completed",
          latestOutcome: "unknown",
          attemptCount: 1
        })
      ])
    );
    expect(attempts.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_runtime_live",
          providerCallSessionId: "call_live_1",
          status: "completed",
          outcome: "unknown"
        })
      ])
    );
    expect(calls.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_runtime_live",
          provider: "telnyx",
          status: "completed",
          outcome: "unknown"
        })
      ])
    );
  });

  it("rejects telnyx runtime events with invalid signatures", async () => {
    const { publicKey } = generateKeyPairSync("ed25519");
    const publicKeyPem = publicKey.export({
      type: "spki",
      format: "pem"
    }).toString();
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: publicKeyPem,
        VOICE_SALES_PROJECT_ID: "project_duplicate_runtime",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const payload = JSON.stringify({
      data: {
        id: "evt_bad_sig",
        occurred_at: "2026-06-08T10:00:00.000Z",
        event_type: "call.initiated",
        payload: {
          call_control_id: "call_bad_sig",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": String(Math.floor(Date.now() / 1000)),
        "telnyx-signature-ed25519": "invalid-signature"
      }
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual(
      expect.objectContaining({
        error: "invalid_telnyx_webhook_signature"
      })
    );
  });

  it("dispatches live-start calls with saved provider settings when telnyx env runtime fields are absent", async () => {
    let dispatched = false;
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_saved_live",
      outboundVoiceProfileId: "ovp_saved_live",
      defaultFromNumber: "+491555555555",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });

    const app = buildServer({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_live",
        API_PUBLIC_BASE_URL: "https://voice.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input) => {
        const url = String(input);

        if (url.includes("api.telnyx.com/v2/credential_connections/conn_saved_live")) {
          return new Response(JSON.stringify({ data: { id: "conn_saved_live" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_saved_live")) {
          return new Response(JSON.stringify({ data: { id: "ovp_saved_live" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491555555555" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url === "https://api.openai.com/v1/realtime/client_secrets") {
          return new Response(
            JSON.stringify({
              client_secret: {
                value: "ek_demo",
                expires_at: 1_717_171_717
              },
              type: "realtime"
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url === "https://api.telnyx.com/v2/calls") {
          throw new Error("live_start_should_not_dial_in_request");
        }

        throw new Error(`unexpected_fetch:${url}`);
      },
      callDispatch: {
        driver: "memory",
        async dispatchDryRunCall() {
          throw new Error("not_used");
        },
        async dispatchLiveCallStart(input) {
          dispatched = true;
          expect(input.connectionId).toBe("conn_saved_live");
          expect(input.fromNumber).toBe("+491555555555");
          expect(input.targetNumber).toBe("+491778022488");
          expect(input.instructions).toBe("Start a real call using the saved provider config.");
          return {
            jobId: "job_live_saved_provider"
          };
        },
        async dispatchTelnyxRuntimeEvent() {
          throw new Error("not_used");
        },
        async close() {}
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/live-start",
      payload: {
        projectId: "project_live_saved_provider",
        leadId: "lead_live_saved_provider",
        targetNumber: "+491778022488",
        agentName: "Closer Live Saved Provider",
        instructions: "Start a real call using the saved provider config.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        }
      }
    });

    expect(dispatched).toBe(true);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(
      expect.objectContaining({
        job: expect.objectContaining({
          jobId: "job_live_saved_provider"
        }),
        blueprint: expect.objectContaining({
          connectionId: "conn_saved_live",
          outboundVoiceProfileId: "ovp_saved_live",
          fromNumber: "+491555555555"
        })
      })
    );
  });

  it("dispatches live-start calls when the telnyx api key only exists in saved secrets", async () => {
    let dispatched = false;
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_saved_secret_live",
      outboundVoiceProfileId: "ovp_saved_secret_live",
      defaultFromNumber: "+491566666666",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "KEY_saved_only"
    });

    const app = buildServer({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input) => {
        const url = String(input);

        if (url.includes("api.telnyx.com/v2/credential_connections/conn_saved_secret_live")) {
          return new Response(JSON.stringify({ data: { id: "conn_saved_secret_live" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_saved_secret_live")) {
          return new Response(JSON.stringify({ data: { id: "ovp_saved_secret_live" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491566666666" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url === "https://api.openai.com/v1/realtime/client_secrets") {
          return new Response(
            JSON.stringify({
              client_secret: {
                value: "ek_demo",
                expires_at: 1_717_171_717
              },
              type: "realtime"
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url === "https://api.telnyx.com/v2/calls") {
          throw new Error("live_start_should_not_dial_in_request");
        }

        throw new Error(`unexpected_fetch:${url}`);
      },
      callDispatch: {
        driver: "memory",
        async dispatchDryRunCall() {
          throw new Error("not_used");
        },
        async dispatchLiveCallStart(input) {
          dispatched = true;
          expect(input.connectionId).toBe("conn_saved_secret_live");
          expect(input.instructions).toBe("Start a real call using the saved secret.");
          return {
            jobId: "job_live_saved_secret"
          };
        },
        async dispatchTelnyxRuntimeEvent() {
          throw new Error("not_used");
        },
        async close() {}
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/live-start",
      payload: {
        projectId: "project_live_saved_secret",
        leadId: "lead_live_saved_secret",
        targetNumber: "+491778022488",
        agentName: "Closer Live Saved Secret",
        instructions: "Start a real call using the saved secret.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        }
      }
    });

    expect(dispatched).toBe(true);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(
      expect.objectContaining({
        job: expect.objectContaining({
          jobId: "job_live_saved_secret"
        }),
        blueprint: expect.objectContaining({
          connectionId: "conn_saved_secret_live",
          outboundVoiceProfileId: "ovp_saved_secret_live",
          fromNumber: "+491566666666"
        })
      })
    );
  });

  it("ignores duplicate signed telnyx completed events", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const publicKeyPem = publicKey.export({
      type: "spki",
      format: "pem"
    }).toString();
    const callStore = createMemoryCallStore();
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      callStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        VOICE_SALES_PROJECT_ID: "project_duplicate_runtime",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: publicKeyPem,
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const payload = JSON.stringify({
      data: {
        id: "evt_duplicate_1",
        occurred_at: "2026-06-08T10:00:20.000Z",
        event_type: "call.hangup",
        payload: {
          call_control_id: "call_duplicate_1",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signTelnyxWebhookPayload(payload, privateKey, timestamp);

    const first = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": timestamp,
        "telnyx-signature-ed25519": signature
      }
    });

    const second = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": timestamp,
        "telnyx-signature-ed25519": signature
      }
    });

    const calls = await app.inject({
      method: "GET",
      url: "/calls"
    });
    const attempts = await app.inject({
      method: "GET",
      url: "/calls/attempts"
    });

    const duplicateCalls = calls.json().items.filter((item: { targetNumber: string }) => item.targetNumber === "+492222222222");
    const duplicateAttempts = attempts.json().items.filter(
      (item: { targetNumber: string }) => item.targetNumber === "+492222222222"
    );

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    expect(duplicateCalls).toHaveLength(1);
    expect(duplicateCalls[0]?.events).toHaveLength(1);
    expect(duplicateAttempts).toHaveLength(1);
    expect(duplicateAttempts[0]?.events).toHaveLength(1);
  });

  it("accepts signed telnyx events when the public key only exists in saved secrets", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const publicKeyPem = publicKey.export({
      type: "spki",
      format: "pem"
    }).toString();
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_PUBLIC_KEY",
      scope: "platform",
      value: publicKeyPem
    });

    const app = buildServer({
      settingsStore,
      callStore: createMemoryCallStore(),
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "redis://127.0.0.1:6379",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_live",
        VOICE_SALES_PROJECT_ID: "project_saved_key_runtime",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const payload = JSON.stringify({
      data: {
        id: "evt_saved_key_1",
        occurred_at: "2026-06-08T10:00:20.000Z",
        event_type: "call.hangup",
        payload: {
          call_control_id: "call_saved_key_1",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signTelnyxWebhookPayload(payload, privateKey, timestamp);

    const response = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": timestamp,
        "telnyx-signature-ed25519": signature
      }
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual(
      expect.objectContaining({
        normalized: expect.objectContaining({
          eventId: "evt_saved_key_1"
        })
      })
    );
  });

  it("rejects live call start when the runtime audit is not ready", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async () =>
        new Response(JSON.stringify({ errors: [{ code: "10009", detail: "Authentication failed" }] }), {
          status: 401,
          headers: { "content-type": "application/json" }
        })
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/live-start",
      payload: {
        projectId: "project_live",
        targetNumber: "+491778022488",
        agentName: "Closer Live",
        instructions: "Start a real call.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        }
      }
    });

    expect(response.statusCode).toBe(412);
    expect(response.json()).toEqual(
      expect.objectContaining({
        error: "live_runtime_not_ready",
        audit: expect.objectContaining({
          overall: "FAIL"
        })
      })
    );
  });

  it("starts a live telnyx call, queues it, and persists telnyx runtime ids", async () => {
    const app = buildServer({
      settingsStore: createMemorySettingsStore(),
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_live",
        API_PUBLIC_BASE_URL: "https://voice.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        TELNYX_CONNECTION_ID: "conn_live_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);

        if (url.includes("api.telnyx.com/v2/credential_connections/conn_live_1")) {
          return new Response(JSON.stringify({ data: { id: "conn_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_live_1")) {
          return new Response(JSON.stringify({ data: { id: "ovp_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [{ phone_number: "+491234567890" }] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("api.telnyx.com/v2/verified_numbers")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url === "https://api.openai.com/v1/realtime/client_secrets") {
          return new Response(
            JSON.stringify({
              client_secret: {
                value: "ek_demo",
                expires_at: 1_717_171_717
              },
              type: "realtime"
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        if (url === "https://api.telnyx.com/v2/calls") {
          expect(JSON.parse(String(init?.body))).toEqual(
            expect.objectContaining({
              connection_id: "conn_live_1",
              from: "+491234567890",
              to: "+491778022488",
              webhook_url: "https://voice.example.com/calls/events/telnyx",
              webhook_url_method: "POST"
            })
          );
          return new Response(
            JSON.stringify({
              data: {
                call_control_id: "call_control_live_1",
                call_leg_id: "call_leg_live_1",
                call_session_id: "call_session_live_1",
                command_id: "cmd_live_1"
              }
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        throw new Error(`unexpected_fetch:${url}`);
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_API_KEY",
        scope: "platform",
        value: "sk-live"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "OPENAI_WEBHOOK_SECRET",
        scope: "platform",
        value: "whsec_live"
      }
    });

    await app.inject({
      method: "POST",
      url: "/settings/secrets",
      payload: {
        name: "TELNYX_API_KEY",
        scope: "platform",
        value: "KEY_live"
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/calls/live-start",
      payload: {
        projectId: "project_live",
        leadId: "lead_live",
        targetNumber: "+491778022488",
        agentName: "Closer Live",
        instructions: "Start a real call.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        }
      }
    });

    const calls = await app.inject({
      method: "GET",
      url: "/calls"
    });
    const sessions = await app.inject({
      method: "GET",
      url: "/calls/sessions"
    });
    const attempts = await app.inject({
      method: "GET",
      url: "/calls/attempts"
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(
      expect.objectContaining({
        job: expect.objectContaining({
          jobId: expect.stringContaining("memory:")
        }),
        call: expect.objectContaining({
          status: "queued",
          outcome: "unknown",
          targetNumber: "+491778022488",
          events: []
        })
      })
    );
    expect(sessions.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_live",
          providerCallSessionId: "call_session_live_1",
          status: "queued"
        })
      ])
    );
    expect(attempts.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_live",
          providerCallSessionId: "call_session_live_1",
          events: [
            expect.objectContaining({
              eventType: "call_session.created"
            })
          ]
        })
      ])
    );
    expect(calls.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_live",
          status: "queued",
          events: [
            expect.objectContaining({
              callSessionId: "call_session_live_1"
            })
          ]
        })
      ])
    );
  });

  it("processes a live-start job in the worker and updates queued runtime records with telnyx ids", async () => {
    const callStore = createMemoryCallStore();
    const now = "2026-06-08T00:00:00.000Z";
    const session = await callStore.createCallSession({
      projectId: "project_live",
      leadId: "lead_live",
      provider: "telnyx",
      agentName: "Closer Live",
      targetNumber: "+491778022488",
      fromNumber: "+491234567890",
      status: "queued",
      workflowIds: ["wf_live"],
      attemptCount: 1,
      latestAttemptAt: now,
      createdAt: now,
      updatedAt: now
    });
    const attempt = await callStore.createCallAttempt({
      callSessionRecordId: session.id,
      attemptNumber: 1,
      projectId: "project_live",
      leadId: "lead_live",
      provider: "telnyx",
      agentName: "Closer Live",
      targetNumber: "+491778022488",
      fromNumber: "+491234567890",
      status: "queued",
      outcome: "unknown",
      workflowIds: ["wf_live"],
      startedAt: now,
      createdAt: now,
      updatedAt: now,
      events: []
    });
    const call = await callStore.createCall({
      callSessionRecordId: session.id,
      callAttemptRecordId: attempt.id,
      projectId: "project_live",
      leadId: "lead_live",
      provider: "telnyx",
      agentName: "Closer Live",
      targetNumber: "+491778022488",
      fromNumber: "+491234567890",
      status: "queued",
      outcome: "unknown",
      workflowIds: ["wf_live"],
      createdAt: now,
      updatedAt: now,
      events: []
    });

    const processed = await processLiveCallStartJob(
      {
        projectId: "project_live",
        leadId: "lead_live",
        provider: "telnyx",
        agentName: "Closer Live",
        instructions: "Start the worker-managed live call.",
        targetNumber: "+491778022488",
        fromNumber: "+491234567890",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-4o-realtime-preview",
          voice: "marin",
          transport: "sip",
          language: "de",
          promptVersion: "v2",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        workflowIds: ["wf_live"],
        connectionId: "conn_live_1",
        sessionRecordId: session.id,
        attemptRecordId: attempt.id,
        callRecordId: call.id
      },
      {
        apiKey: "KEY_live"
      },
      callStore,
      async (input, init) => {
        if (String(input) !== "https://api.telnyx.com/v2/calls") {
          throw new Error(`unexpected_fetch:${String(input)}`);
        }

        expect(JSON.parse(String(init?.body))).toEqual(
          expect.objectContaining({
            connection_id: "conn_live_1",
            from: "+491234567890",
            to: "+491778022488"
          })
        );

        return new Response(
          JSON.stringify({
            data: {
              call_control_id: "call_control_live_1",
              call_leg_id: "call_leg_live_1",
              call_session_id: "call_session_live_1",
              command_id: "cmd_live_1"
            }
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" }
          }
        );
      }
    );

    expect(processed).toEqual(
      expect.objectContaining({
        dialed: expect.objectContaining({
          callControlId: "call_control_live_1",
          callSessionId: "call_session_live_1"
        }),
        session: expect.objectContaining({
          providerCallSessionId: "call_session_live_1"
        }),
        attempt: expect.objectContaining({
          providerCallSessionId: "call_session_live_1",
          events: [
            expect.objectContaining({
              eventType: "call_session.created"
            })
          ]
        }),
        call: expect.objectContaining({
          status: "queued",
          events: [
            expect.objectContaining({
              callSessionId: "call_session_live_1"
            })
          ]
        })
      })
    );
  });

  it("rejects unmatched telnyx runtime events instead of creating synthetic runtime records", async () => {
    const callStore = createMemoryCallStore();

    await expect(
      processTelnyxRuntimeEventJob(
        {
          provider: "telnyx",
          eventId: "evt_unmatched_1",
          externalEventType: "call.initiated",
          eventType: "call_session.created",
          occurredAt: "2026-06-08T12:00:00.000Z",
          callSessionId: "call_session_unmatched_1",
          from: "+491234567890",
          to: "+491778022488"
        },
        callStore
      )
    ).rejects.toThrow("unmatched_telnyx_runtime_event");

    expect(await callStore.listCallSessions()).toEqual([]);
    expect(await callStore.listCallAttempts()).toEqual([]);
    expect(await callStore.listCalls()).toEqual([]);
  });
});

describe("voice gateway normalization", () => {
  it("normalizes a telnyx call event into the canonical call model", async () => {
    const normalized = normalizeTelnyxEvent({
      data: {
        id: "evt_123",
        occurred_at: "2026-06-07T12:00:00.000Z",
        event_type: "call.initiated",
        payload: {
          call_control_id: "call_123",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });

    expect(normalized.provider).toBe("telnyx");
    expect(normalized.eventType).toBe("call_session.created");
    expect(normalized.callSessionId).toBe("call_123");
  });

  it("exposes normalization and provider health routes", async () => {
    const app = buildVoiceGateway();

    const health = await app.inject({
      method: "GET",
      url: "/provider-health"
    });

    const normalized = await app.inject({
      method: "POST",
      url: "/events/telnyx/normalize",
      payload: {
        data: {
          id: "evt_456",
          occurred_at: "2026-06-07T12:00:00.000Z",
          event_type: "call.answered",
          payload: {
            call_control_id: "call_456",
            from: "+491111111111",
            to: "+492222222222"
          }
        }
      }
    });

    expect(health.statusCode).toBe(200);
    expect(health.json().providers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "telnyx"
        })
      ])
    );
    expect(normalized.statusCode).toBe(200);
    expect(normalized.json()).toEqual(
      expect.objectContaining({
        eventType: "call_session.answered"
      })
    );
  });

  it("validates telnyx runtime resources through the gateway route", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_CONNECTION_ID: "conn_live_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith("/v2/credential_connections/conn_live_1")) {
          return new Response(JSON.stringify({ data: { id: "conn_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.endsWith("/v2/outbound_voice_profiles/ovp_live_1")) {
          return new Response(JSON.stringify({ data: { id: "ovp_live_1" } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("/v2/phone_numbers")) {
          return new Response(JSON.stringify({ data: [], meta: { total_results: 0 } }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        if (url.includes("/v2/verified_numbers")) {
          return new Response(
            JSON.stringify({
              data: [{ phone_number: "+491234567890" }],
              meta: { total_results: 1 }
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" }
            }
          );
        }

        return new Response(JSON.stringify({ error: "unexpected_path", url }), {
          status: 500,
          headers: { "content-type": "application/json" }
        });
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/provider-health/telnyx/validate"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        provider: "telnyx",
        status: "ready",
        matchedConnection: true,
        matchedOutboundVoiceProfile: true,
        matchedCallerNumber: true,
        callerNumberSource: "verified_numbers"
      })
    );
  });

  it("rejects malformed telnyx api keys before calling carrier validation endpoints", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "replace-me",
        TELNYX_CONNECTION_ID: "conn_live_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async () => {
        throw new Error("carrier_validation_should_not_run");
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/provider-health/telnyx/validate"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        provider: "telnyx",
        status: "invalid_key_format",
        message: "TELNYX_API_KEY is not a Telnyx V2 key. Expected a value starting with KEY_."
      })
    );
  });

  it("surfaces invalid telnyx credentials even before runtime ids are present", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_invalid",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async () =>
        new Response(JSON.stringify({ errors: [{ code: "10009", detail: "Authentication failed" }] }), {
          status: 401,
          headers: { "content-type": "application/json" }
        })
    });

    const response = await app.inject({
      method: "GET",
      url: "/provider-health/telnyx/validate"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        provider: "telnyx",
        status: "invalid_credentials",
        message: "Telnyx rejected the configured API key."
      })
    );
  });

  it("validates openai realtime runtime through the gateway route", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        TELNYX_CONNECTION_ID: "conn_live_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        expect(String(input)).toBe("https://api.openai.com/v1/realtime/client_secrets");
        expect(init?.method).toBe("POST");
        expect(init?.headers).toEqual(
          expect.objectContaining({
            Authorization: "Bearer sk-live"
          })
        );
        expect(JSON.parse(String(init?.body))).toEqual(
          expect.objectContaining({
            session: expect.objectContaining({
              type: "realtime",
              model: "gpt-realtime",
              instructions: "You are a German outbound closer. Keep answers short."
            })
          })
        );

        return new Response(
          JSON.stringify({
            client_secret: {
              value: "ek_demo",
              expires_at: 1_717_171_717
            },
            type: "realtime",
            model: "gpt-realtime"
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" }
          }
        );
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/provider-health/openai/validate",
      payload: {
        projectId: "project_alpha",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [
          {
            provider: "telnyx",
            connectionId: "conn_saved_1",
            outboundVoiceProfileId: "ovp_saved_1",
            defaultFromNumber: "+499999999999",
            dailySpendLimit: 750,
            concurrentCallLimit: 25
          }
        ],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: ["wf_callback_no_answer"]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        provider: "openai",
        status: "ready",
        message: "OpenAI Realtime accepted the runtime session configuration.",
        clientSecretExpiresAt: 1_717_171_717
      })
    );
  });

  it("surfaces invalid openai credentials through the gateway route", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-invalid",
        TELNYX_CONNECTION_ID: "conn_live_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_live_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: "Invalid API key" } }), {
          status: 401,
          headers: { "content-type": "application/json" }
        })
    });

    const response = await app.inject({
      method: "POST",
      url: "/provider-health/openai/validate",
      payload: {
        projectId: "project_alpha",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: []
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        provider: "openai",
        status: "invalid_credentials",
        message: "OpenAI rejected the configured API key."
      })
    );
  });

  it("returns a combined live runtime audit from the gateway route", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_gateway",
        API_PUBLIC_BASE_URL: "https://api.example.com",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        TELNYX_API_KEY: "KEY_invalid",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input) => {
        const url = String(input);

        if (url.includes("api.telnyx.com")) {
          return new Response(JSON.stringify({ errors: [{ code: "10009", detail: "Authentication failed" }] }), {
            status: 401,
            headers: { "content-type": "application/json" }
          });
        }

        throw new Error(`unexpected_fetch:${url}`);
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/provider-health/live-audit"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "FAIL",
        checks: expect.arrayContaining([
          expect.objectContaining({
            id: "control-plane.openai-key",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "openai.sip-uri",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "openai.webhook-event-url",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "telnyx.webhook-override-url",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "openai.webhook-secret",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "telnyx.provider-validation",
            level: "FAIL",
            message: "Telnyx rejected the configured API key."
          })
        ])
      })
    );
  });

  it("returns a public routing manifest from the gateway route", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_gateway_manifest",
      outboundVoiceProfileId: "ovp_gateway_manifest",
      defaultFromNumber: "+491299999999",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });

    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_gateway_manifest",
        API_PUBLIC_BASE_URL: "https://api.example.com",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/provider-health/routing-manifest"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "ready",
        openAi: expect.objectContaining({
          projectId: "proj_gateway_manifest",
          sipUri: "sip:proj_gateway_manifest@sip.api.openai.com;transport=tls",
          webhookEventUrl: "https://gateway.example.com/webhooks/openai/realtime",
          webhookSecretConfigured: true
        }),
        telnyx: expect.objectContaining({
          eventsWebhookUrl: "https://api.example.com/calls/events/telnyx",
          connectionId: "conn_gateway_manifest",
          outboundVoiceProfileId: "ovp_gateway_manifest",
          defaultCallerNumber: "+491299999999"
        })
      })
    );
  });

  it("returns a public reachability audit from the gateway route", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_gateway_public_audit_1",
      outboundVoiceProfileId: "ovp_gateway_public_audit_1",
      defaultFromNumber: "+491277777777",
      dailySpendLimit: 300,
      concurrentCallLimit: 12
    });

    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);

      if (
        url === "https://gateway.example.com/webhooks/openai/realtime" ||
        url === "https://api.example.com/calls/events/telnyx"
      ) {
        return new Response(JSON.stringify({ status: "ready" }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }

      throw new Error(`unexpected_fetch:${url}`);
    };

    const app = buildVoiceGateway({
      settingsStore,
      fetchImpl,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        OPENAI_PROJECT_ID: "proj_gateway_public_audit",
        API_PUBLIC_BASE_URL: "https://api.example.com",
        VOICE_GATEWAY_PUBLIC_BASE_URL: "https://gateway.example.com",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_PUBLIC_KEY: "public_key_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/provider-health/public-audit"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        overall: "PASS",
        checks: expect.arrayContaining([
          expect.objectContaining({
            id: "routing.openai-webhook-reachability",
            level: "PASS"
          }),
          expect.objectContaining({
            id: "routing.telnyx-events-webhook-reachability",
            level: "PASS"
          })
        ])
      })
    );
  });

  it("uses saved secrets for openai runtime validation when env secrets are absent on the gateway route", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "sk-saved-gateway"
    });

    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: "Invalid API key" } }), {
          status: 401,
          headers: { "content-type": "application/json" }
        })
    });

    const response = await app.inject({
      method: "POST",
      url: "/provider-health/openai/validate",
      payload: {
        projectId: "project_alpha",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [
          {
            provider: "telnyx",
            connectionId: "conn_saved_validate",
            outboundVoiceProfileId: "ovp_saved_validate",
            defaultFromNumber: "+491234567890",
            dailySpendLimit: 500,
            concurrentCallLimit: 20
          }
        ],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: []
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        provider: "openai",
        status: "invalid_credentials",
        message: "OpenAI rejected the configured API key."
      })
    );
  });

  it("uses saved secrets for the gateway session blueprint route when env secrets are absent", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "sk-saved-blueprint"
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "KEY_saved_blueprint"
    });

    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      resolveSecretReference: async () => undefined
    });

    const response = await app.inject({
      method: "POST",
      url: "/sessions/blueprint",
      payload: {
        projectId: "project_saved_blueprint",
        agentName: "Closer Saved Blueprint",
        instructions: "Use stored secrets for this blueprint.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [
          {
            provider: "telnyx",
            connectionId: "conn_saved_blueprint",
            outboundVoiceProfileId: "ovp_saved_blueprint",
            defaultFromNumber: "+491888888888",
            dailySpendLimit: 500,
            concurrentCallLimit: 20
          }
        ],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: []
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        session: expect.objectContaining({
          connectionId: "conn_saved_blueprint",
          outboundVoiceProfileId: "ovp_saved_blueprint",
          fromNumber: "+491888888888"
        })
      })
    );
  });

  it("accepts an incoming openai realtime sip call through the webhook route", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        VOICE_AGENT_INSTRUCTIONS: "You are a German closer on inbound SIP calls.",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        expect(String(input)).toBe("https://api.openai.com/v1/realtime/calls/call_openai_1/accept");
        expect(init?.method).toBe("POST");
        expect(JSON.parse(String(init?.body))).toEqual(
          expect.objectContaining({
            type: "realtime",
            model: "gpt-realtime",
            instructions: "You are a German closer on inbound SIP calls.",
            audio: {
              output: {
                voice: "alloy"
              }
            }
          })
        );
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      },
      sidebandConnector: () => ({
        addEventListener(event, listener) {
          if (event === "open") {
            queueMicrotask(() => listener());
          }
        },
        send() {},
        close() {}
      }),
      verifyOpenAiWebhook: async () => ({
        object: "event",
        id: "evt_openai_1",
        type: "realtime.call.incoming",
        created_at: 1_750_287_018,
        data: {
          call_id: "call_openai_1",
          sip_headers: [
            { name: "From", value: "sip:+491778022488@sip.telnyx.com" },
            { name: "To", value: "sip:proj_demo@sip.api.openai.com;transport=tls" }
          ]
        }
      })
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/openai/realtime",
      headers: {
        "content-type": "application/json",
        "webhook-id": "wh_123",
        "webhook-timestamp": "1750287078",
        "webhook-signature": "v1,signature"
      },
      payload: JSON.stringify({
        object: "event",
        id: "evt_openai_1",
        type: "realtime.call.incoming",
        created_at: 1_750_287_018,
        data: {
          call_id: "call_openai_1"
        }
      })
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "accepted",
        eventType: "realtime.call.incoming",
        callId: "call_openai_1",
        model: "gpt-realtime",
        voice: "alloy",
        sidebandWebSocketUrl: "wss://api.openai.com/v1/realtime?call_id=call_openai_1",
        sidebandStatus: "connected"
      })
    );
  });

  it("accepts an incoming openai realtime sip call using saved webhook and api secrets", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "sk-saved-webhook"
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "whsec_saved_webhook"
    });

    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url === "https://api.openai.com/v1/realtime/calls/call_openai_saved/accept") {
          expect(init?.headers).toEqual(
            expect.objectContaining({
              Authorization: "Bearer sk-saved-webhook"
            })
          );
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        throw new Error(`unexpected_fetch:${url}`);
      },
      sidebandConnector: () => ({
        addEventListener(event, listener) {
          if (event === "open") {
            queueMicrotask(() => listener());
          }
        },
        send() {},
        close() {}
      }),
      verifyOpenAiWebhook: async (_body, _headers, secret) => {
        expect(secret).toBe("whsec_saved_webhook");
        return {
          object: "event",
          id: "evt_openai_saved",
          type: "realtime.call.incoming",
          created_at: 1_750_287_018,
          data: {
            call_id: "call_openai_saved"
          }
        };
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/openai/realtime",
      headers: {
        "content-type": "application/json",
        "webhook-id": "wh_123",
        "webhook-timestamp": "1750287078",
        "webhook-signature": "v1,signature"
      },
      payload: JSON.stringify({
        object: "event",
        id: "evt_openai_saved",
        type: "realtime.call.incoming",
        created_at: 1_750_287_018,
        data: {
          call_id: "call_openai_saved"
        }
      })
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "accepted",
        callId: "call_openai_saved"
      })
    );
  });

  it("uses saved runtime settings for openai sip accept payload and sideband defaults", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "sk-saved-runtime-settings"
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "whsec_saved_runtime_settings"
    });
    await settingsStore.saveRuntimeSettings({
      defaultProjectId: "project_runtime_settings",
      openAiProjectId: "proj_runtime_settings",
      apiPublicBaseUrl: "https://api.runtime.example.com",
      voiceGatewayPublicBaseUrl: "https://gateway.runtime.example.com",
      testTargetNumber1: "+491778022488",
      testTargetNumber2: "",
      voiceRuntimeModel: "gpt-4o-realtime-preview",
      voiceRuntimeVoice: "marin",
      voiceRuntimeLanguage: "de",
      voiceAgentName: "Runtime Closer",
      voiceAgentInstructions: "Use the runtime settings instructions.",
      voiceInitialResponse: "Use the runtime settings greeting."
    });

    let sentSidebandMessage: string | null = null;
    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url === "https://api.openai.com/v1/realtime/calls/call_openai_runtime_settings/accept") {
          expect(init?.headers).toEqual(
            expect.objectContaining({
              Authorization: "Bearer sk-saved-runtime-settings"
            })
          );
          expect(JSON.parse(String(init?.body))).toEqual({
            type: "realtime",
            model: "gpt-4o-realtime-preview",
            instructions: "Use the runtime settings instructions.",
            audio: {
              output: {
                voice: "marin"
              }
            }
          });
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "content-type": "application/json" }
          });
        }

        throw new Error(`unexpected_fetch:${url}`);
      },
      sidebandConnector: () => ({
        addEventListener(event, listener) {
          if (event === "open") {
            queueMicrotask(() => listener());
          }
        },
        send(data) {
          sentSidebandMessage = data;
        },
        close() {}
      }),
      verifyOpenAiWebhook: async (_body, _headers, secret) => {
        expect(secret).toBe("whsec_saved_runtime_settings");
        return {
          object: "event",
          id: "evt_openai_runtime_settings",
          type: "realtime.call.incoming",
          created_at: 1_750_287_018,
          data: {
            call_id: "call_openai_runtime_settings"
          }
        };
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/openai/realtime",
      headers: {
        "content-type": "application/json",
        "webhook-id": "wh_runtime_settings",
        "webhook-timestamp": "1750287078",
        "webhook-signature": "v1,signature"
      },
      payload: JSON.stringify({
        object: "event",
        id: "evt_openai_runtime_settings",
        type: "realtime.call.incoming",
        created_at: 1_750_287_018,
        data: {
          call_id: "call_openai_runtime_settings"
        }
      })
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "accepted",
        callId: "call_openai_runtime_settings",
        agentName: "Runtime Closer",
        model: "gpt-4o-realtime-preview",
        voice: "marin"
      })
    );
    expect(sentSidebandMessage).toBe(
      JSON.stringify({
        type: "response.create",
        response: {
          instructions: "Use the runtime settings greeting."
        }
      })
    );
  });

  it("passes the effective openai api key into the webhook verifier", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "sk-saved-verifier"
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_WEBHOOK_SECRET",
      scope: "platform",
      value: "whsec-saved-verifier"
    });

    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" }
        }),
      sidebandConnector: () => ({
        addEventListener(event, listener) {
          if (event === "open") {
            queueMicrotask(() => listener());
          }
        },
        send() {},
        close() {}
      }),
      verifyOpenAiWebhook: async (_body, _headers, secret, apiKey) => {
        expect(secret).toBe("whsec-saved-verifier");
        expect(apiKey).toBe("sk-saved-verifier");
        return {
          object: "event",
          id: "evt_openai_saved_verifier",
          type: "realtime.call.incoming",
          created_at: 1_750_287_018,
          data: {
            call_id: "call_openai_saved_verifier"
          }
        };
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/openai/realtime",
      headers: {
        "content-type": "application/json",
        "webhook-id": "wh_saved_verifier",
        "webhook-timestamp": "1750287078",
        "webhook-signature": "v1,signature"
      },
      payload: JSON.stringify({
        object: "event",
        id: "evt_openai_saved_verifier",
        type: "realtime.call.incoming",
        created_at: 1_750_287_018,
        data: {
          call_id: "call_openai_saved_verifier"
        }
      })
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({
        status: "accepted",
        callId: "call_openai_saved_verifier"
      })
    );
  });

  it("rejects openai sip webhooks with invalid signatures", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        OPENAI_WEBHOOK_SECRET: "whsec_live",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      verifyOpenAiWebhook: async () => {
        throw new Error("invalid_signature");
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/openai/realtime",
      headers: {
        "content-type": "application/json",
        "webhook-id": "wh_123",
        "webhook-timestamp": "1750287078",
        "webhook-signature": "v1,invalid"
      },
      payload: JSON.stringify({
        object: "event",
        id: "evt_openai_1",
        type: "realtime.call.incoming",
        created_at: 1_750_287_018,
        data: {
          call_id: "call_openai_1"
        }
      })
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(
      expect.objectContaining({
        error: "openai_realtime_webhook_failed",
        message: "invalid_signature"
      })
    );
  });
});

describe("openai realtime adapter", () => {
  it("creates a german realtime agent definition and session blueprint from runtime config", async () => {
    expect(
      providerSecretWriteSchema.parse({
        name: "TELNYX_API_KEY",
        scope: "platform",
        value: "secret"
      }).name
    ).toBe("TELNYX_API_KEY");

    const runtime = buildRealtimeAgentDefinition({
      agentName: "Closer DE",
      instructions: "You are a German outbound closer. Keep answers short.",
      runtimeConfig: {
        provider: "openai",
        model: "gpt-realtime",
        voice: "alloy",
        transport: "sip",
        language: "de",
        promptVersion: "v1",
        toolNames: ["save_call_outcome", "schedule_callback"]
      }
    });

    expect(runtime.agent.toJSON().name).toBe("Closer DE");
    expect(runtime.runtime.transport).toBe("sip");
    expect(runtime.runtime.model).toBe("gpt-realtime");

    const blueprint = buildRealtimeSessionBlueprint({
      projectId: "project_alpha",
      agentName: "Closer DE",
      instructions: "You are a German outbound closer. Keep answers short.",
      runtimeConfig: {
        provider: "openai",
        model: "gpt-realtime",
        voice: "alloy",
        transport: "sip",
        language: "de",
        promptVersion: "v1",
        toolNames: ["save_call_outcome", "schedule_callback"]
      },
      providerConfigs: [
        {
          provider: "telnyx",
          connectionId: "conn_live_1",
          outboundVoiceProfileId: "ovp_live_1",
          defaultFromNumber: "+491234567890",
          dailySpendLimit: 750,
          concurrentCallLimit: 25
        }
      ],
      secretDescriptors: [
        {
          name: "OPENAI_API_KEY",
          scope: "platform",
          status: "valid"
        },
        {
          name: "TELNYX_API_KEY",
          scope: "platform",
          status: "valid"
        }
      ],
      workflowIds: ["wf_callback_no_answer"]
    });

    expect(blueprint.session.provider).toBe("telnyx");
    expect(blueprint.session.requiredSecrets).toEqual(["OPENAI_API_KEY", "TELNYX_API_KEY"]);
    expect(blueprint.session.workflowIds).toEqual(["wf_callback_no_answer"]);
    expect(
      buildOpenAiRealtimeClientSecretRequest({
        projectId: "project_alpha",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [
          {
            provider: "telnyx",
            connectionId: "conn_live_1",
            outboundVoiceProfileId: "ovp_live_1",
            defaultFromNumber: "+491234567890",
            dailySpendLimit: 750,
            concurrentCallLimit: 25
          }
        ],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: ["wf_callback_no_answer"]
      }).payload
    ).toEqual(
      expect.objectContaining({
        session: expect.objectContaining({
          type: "realtime",
          model: "gpt-realtime",
          instructions: "You are a German outbound closer. Keep answers short."
        })
      })
    );

    const app = buildVoiceGateway();
    const response = await app.inject({
      method: "POST",
      url: "/sessions/blueprint",
      payload: {
        projectId: "project_alpha",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [
          {
            provider: "telnyx",
            connectionId: "conn_live_1",
            outboundVoiceProfileId: "ovp_live_1",
            defaultFromNumber: "+491234567890",
            dailySpendLimit: 750,
            concurrentCallLimit: 25
          }
        ],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: ["wf_callback_no_answer"]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().session.connectionId).toBe("conn_live_1");
  });

  it("prefers injected live runtime env over the saved telnyx provider when building a blueprint", async () => {
    const app = buildVoiceGateway({
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        OPENAI_API_KEY: "sk-live",
        TELNYX_API_KEY: "KEY_live",
        TELNYX_CONNECTION_ID: "conn_runtime_1",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_runtime_1",
        TELNYX_DEFAULT_CALLER_NUMBER: "+491010101010",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/sessions/blueprint",
      payload: {
        projectId: "project_alpha",
        agentName: "Closer DE",
        instructions: "You are a German outbound closer. Keep answers short.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [
          {
            provider: "telnyx",
            connectionId: "conn_saved_1",
            outboundVoiceProfileId: "ovp_saved_1",
            defaultFromNumber: "+499999999999",
            dailySpendLimit: 750,
            concurrentCallLimit: 25
          }
        ],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: ["wf_callback_no_answer"]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().session.connectionId).toBe("conn_runtime_1");
    expect(response.json().session.outboundVoiceProfileId).toBe("ovp_runtime_1");
    expect(response.json().session.fromNumber).toBe("+491010101010");
  });

  it("rejects gateway blueprint builds when stored provider secrets are unresolved references", async () => {
    const settingsStore = createMemorySettingsStore();
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_saved_runtime_1",
      outboundVoiceProfileId: "ovp_saved_runtime_1",
      defaultFromNumber: "+491234567890",
      dailySpendLimit: 500,
      concurrentCallLimit: 20
    });
    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-openai/api-key"
    });
    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "op://OpenAI Voice/voice-sales-os-telnyx/credential"
    });

    const app = buildVoiceGateway({
      settingsStore,
      env: {
        NODE_ENV: "development",
        DATABASE_URL: "https://database.example.com",
        REDIS_URL: "https://redis.example.com",
        PORT_API: "3001",
        PORT_VOICE_GATEWAY: "3002",
        PORT_WEB: "3000"
      },
      resolveSecretReference: async () => undefined
    });

    const response = await app.inject({
      method: "POST",
      url: "/sessions/blueprint",
      payload: {
        projectId: "project_saved_runtime",
        agentName: "Closer Saved Runtime",
        instructions: "Close the call.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        }
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(
      expect.objectContaining({
        error: "invalid_session_blueprint",
        message: "required_provider_secrets_missing"
      })
    );
  });

  it("reports live runtime readiness and missing telnyx runtime fields", () => {
    const snapshot = getProviderHealthSnapshot({
      NODE_ENV: "development",
      DATABASE_URL: "https://database.example.com",
      REDIS_URL: "https://redis.example.com",
      OPENAI_API_KEY: "sk-live",
      TELNYX_API_KEY: "KEY_live",
      WEBHOOK_SHARED_SECRET: "webhook-secret",
      SETTINGS_STORE_DRIVER: "prisma",
      PORT_API: "3001",
      PORT_VOICE_GATEWAY: "3002",
      PORT_WEB: "3000"
    }) as {
      providers: Array<{
        provider: string;
        liveRuntimeReady?: boolean;
        missingRuntimeFields?: string[];
      }>;
    };

    const telnyx = snapshot.providers.find((item) => item.provider === "telnyx");
    expect(telnyx?.liveRuntimeReady).toBe(false);
    expect(telnyx?.missingRuntimeFields).toEqual(
      expect.arrayContaining([
        "TELNYX_CONNECTION_ID",
        "TELNYX_OUTBOUND_VOICE_PROFILE_ID",
        "TELNYX_DEFAULT_CALLER_NUMBER"
      ])
    );
  });

  it("builds the openai sip accept payload from runtime defaults", () => {
    expect(
      buildOpenAiSipAcceptPayload({
        VOICE_AGENT_INSTRUCTIONS: "Answer in German and push to the next closing step."
      })
    ).toEqual(
      expect.objectContaining({
        type: "realtime",
        model: "gpt-realtime",
        instructions: "Answer in German and push to the next closing step.",
        audio: {
          output: {
            voice: "alloy"
          }
        }
      })
    );
  });

  it("prefers runtime telnyx env values over saved provider settings in the gateway blueprint route", async () => {
    const originalEnv = {
      TELNYX_CONNECTION_ID: process.env.TELNYX_CONNECTION_ID,
      TELNYX_OUTBOUND_VOICE_PROFILE_ID: process.env.TELNYX_OUTBOUND_VOICE_PROFILE_ID,
      TELNYX_DEFAULT_CALLER_NUMBER: process.env.TELNYX_DEFAULT_CALLER_NUMBER
    };

    process.env.TELNYX_CONNECTION_ID = "conn_env_live";
    process.env.TELNYX_OUTBOUND_VOICE_PROFILE_ID = "ovp_env_live";
    process.env.TELNYX_DEFAULT_CALLER_NUMBER = "+492222222222";

    const app = buildVoiceGateway();
    const response = await app.inject({
      method: "POST",
      url: "/sessions/blueprint",
      payload: {
        projectId: "project_runtime",
        agentName: "Closer Runtime",
        instructions: "Close the call.",
        runtimeConfig: {
          provider: "openai",
          model: "gpt-realtime",
          voice: "alloy",
          transport: "sip",
          language: "de",
          promptVersion: "v1",
          toolNames: ["save_call_outcome", "schedule_callback"]
        },
        providerConfigs: [
          {
            provider: "telnyx",
            connectionId: "conn_saved",
            outboundVoiceProfileId: "ovp_saved",
            defaultFromNumber: "+491111111111",
            dailySpendLimit: 500,
            concurrentCallLimit: 20
          }
        ],
        secretDescriptors: [
          {
            name: "OPENAI_API_KEY",
            scope: "platform",
            status: "valid"
          },
          {
            name: "TELNYX_API_KEY",
            scope: "platform",
            status: "valid"
          }
        ],
        workflowIds: []
      }
    });

    process.env.TELNYX_CONNECTION_ID = originalEnv.TELNYX_CONNECTION_ID;
    process.env.TELNYX_OUTBOUND_VOICE_PROFILE_ID = originalEnv.TELNYX_OUTBOUND_VOICE_PROFILE_ID;
    process.env.TELNYX_DEFAULT_CALLER_NUMBER = originalEnv.TELNYX_DEFAULT_CALLER_NUMBER;

    expect(response.statusCode).toBe(200);
    expect(response.json().session.connectionId).toBe("conn_env_live");
    expect(response.json().session.outboundVoiceProfileId).toBe("ovp_env_live");
    expect(response.json().session.fromNumber).toBe("+492222222222");
  });
});
