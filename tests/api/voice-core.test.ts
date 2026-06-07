import { beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "../../apps/api/src/index";
import { buildRealtimeAgentDefinition } from "../../apps/voice-gateway/src/openai-realtime-agent";
import { buildVoiceGateway } from "../../apps/voice-gateway/src/index";
import { normalizeTelnyxEvent } from "../../apps/voice-gateway/src/normalize-telnyx-event";
import { resetSettingsStore } from "../../apps/api/src/store/settings-store";
import {
  providerConfigSchema,
  providerSecretWriteSchema,
  secretDescriptorSchema,
  voiceRuntimeConfigSchema
} from "../../packages/domain/src";

beforeEach(() => {
  resetSettingsStore();
});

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
  });
});

describe("voice core api routes", () => {
  it("exposes provider and secret settings metadata", async () => {
    const app = buildServer();

    const providerResponse = await app.inject({
      method: "GET",
      url: "/settings/providers"
    });

    const secretResponse = await app.inject({
      method: "GET",
      url: "/settings/secrets"
    });

    expect(providerResponse.statusCode).toBe(200);
    expect(secretResponse.statusCode).toBe(200);
    expect(providerResponse.json().supportedProviders).toContain("telnyx");
    expect(secretResponse.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_API_KEY"
        })
      ])
    );
  });

  it("stores provider and secret settings via the api", async () => {
    const app = buildServer();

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

    const providers = await app.inject({
      method: "GET",
      url: "/settings/providers"
    });

    const secrets = await app.inject({
      method: "GET",
      url: "/settings/secrets"
    });

    expect(providerWrite.statusCode).toBe(201);
    expect(secretWrite.statusCode).toBe(201);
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
});

describe("openai realtime adapter", () => {
  it("creates a german realtime agent definition from runtime config", () => {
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
  });
});
