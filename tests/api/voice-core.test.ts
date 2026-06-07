import { beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "../../apps/api/src/index";
import {
  buildRealtimeAgentDefinition,
  buildRealtimeSessionBlueprint
} from "../../apps/voice-gateway/src/openai-realtime-agent";
import { buildVoiceGateway } from "../../apps/voice-gateway/src/index";
import { normalizeTelnyxEvent } from "../../apps/voice-gateway/src/normalize-telnyx-event";
import {
  createMemorySettingsStore,
  resetSettingsStore
} from "../../apps/api/src/store/settings-store";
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
});
