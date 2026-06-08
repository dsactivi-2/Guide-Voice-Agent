import { generateKeyPairSync, sign as signMessage } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../../apps/api/src/index";
import { createMemoryCallStore } from "../../apps/api/src/store/call-store";
import { createMemorySettingsStore } from "../../apps/api/src/store/settings-store";
import {
  type CallDispatch,
  createBullmqCallDispatch,
  registerBullmqDryRunWorker,
  registerBullmqLiveStartWorker,
  registerBullmqTelnyxEventWorker
} from "../../apps/workers/src/runtime-queue";

const redisUrl = process.env.REDIS_URL;
const originalFetch = globalThis.fetch;

function signTelnyxWebhookPayload(payload: string, privateKey: Parameters<typeof signMessage>[2], timestamp: string) {
  return signMessage(null, Buffer.from(`${timestamp}|${payload}`, "utf8"), privateKey).toString("base64");
}

describe.skipIf(!redisUrl)("voice core bullmq dispatch", () => {
  const settingsStore = createMemorySettingsStore();
  const callStore = createMemoryCallStore();
  const runtimeEnv: Record<string, string> = {
    NODE_ENV: "development",
    DATABASE_URL: "https://database.example.com",
    REDIS_URL: redisUrl,
    OPENAI_API_KEY: "sk-bullmq",
    OPENAI_WEBHOOK_SECRET: "whsec_bullmq",
    VOICE_SALES_PROJECT_ID: "project_bullmq_runtime",
    OPENAI_PROJECT_ID: "proj_bullmq",
    TELNYX_API_KEY: "KEY_bullmq",
    TELNYX_PUBLIC_KEY: "public_key_bullmq",
    TELNYX_CONNECTION_ID: "conn_bullmq_1",
    TELNYX_OUTBOUND_VOICE_PROFILE_ID: "ovp_bullmq_1",
    TELNYX_DEFAULT_CALLER_NUMBER: "+491234567890",
    PORT_API: "3001",
    PORT_VOICE_GATEWAY: "3002",
    PORT_WEB: "3000",
    CALL_RUNTIME_DRIVER: "bullmq"
  };
  let dispatch: CallDispatch;
  let dryRunWorker: ReturnType<typeof registerBullmqDryRunWorker>;
  let liveStartWorker: ReturnType<typeof registerBullmqLiveStartWorker>;
  let telnyxEventWorker: ReturnType<typeof registerBullmqTelnyxEventWorker>;
  let app: ReturnType<typeof buildServer>;

  beforeAll(async () => {
    globalThis.fetch = async (input, init) => {
      const url = String(input);

      if (url.includes("api.telnyx.com/v2/credential_connections/conn_bullmq_1")) {
        return new Response(JSON.stringify({ data: { id: "conn_bullmq_1" } }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }

      if (url.includes("api.telnyx.com/v2/outbound_voice_profiles/ovp_bullmq_1")) {
        return new Response(JSON.stringify({ data: { id: "ovp_bullmq_1" } }), {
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
            connection_id: "conn_bullmq_1",
            from: "+491234567890",
            to: "+491778022488"
          })
        );
        return new Response(
          JSON.stringify({
            data: {
              call_control_id: "call_control_bullmq_1",
              call_leg_id: "call_leg_bullmq_1",
              call_session_id: "call_session_bullmq_1",
              command_id: "cmd_bullmq_1"
            }
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" }
          }
        );
      }

      throw new Error(`unexpected_fetch:${url}`);
    };

    dispatch = createBullmqCallDispatch(runtimeEnv);
    dryRunWorker = registerBullmqDryRunWorker(callStore, runtimeEnv);
    liveStartWorker = registerBullmqLiveStartWorker(callStore, settingsStore, runtimeEnv);
    telnyxEventWorker = registerBullmqTelnyxEventWorker(callStore, runtimeEnv);
    app = buildServer({
      settingsStore,
      callStore,
      callDispatch: dispatch,
      env: runtimeEnv,
      fetchImpl: globalThis.fetch
    });

    await Promise.all([
      dryRunWorker.waitUntilReady(),
      liveStartWorker.waitUntilReady(),
      telnyxEventWorker.waitUntilReady()
    ]);

    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_bullmq_1",
      outboundVoiceProfileId: "ovp_bullmq_1",
      defaultFromNumber: "+491234567890",
      dailySpendLimit: 750,
      concurrentCallLimit: 25
    });

    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "sk-bullmq"
    });

    await settingsStore.saveSecretDescriptor({
      name: "TELNYX_API_KEY",
      scope: "platform",
      value: "telnyx-bullmq"
    });
  });

  afterAll(async () => {
    await dispatch?.close();
    await dryRunWorker?.close();
    await liveStartWorker?.close();
    await telnyxEventWorker?.close();
    globalThis.fetch = originalFetch;
  });

  it("dispatches a dry-run call through bullmq and persists the result", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/calls/test-console",
      payload: {
        projectId: "project_bullmq",
        targetNumber: "+491701234571",
        leadId: "lead_bullmq",
        agentName: "Closer BullMQ",
        instructions: "Queue the dry-run call.",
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
        projectId: "project_bullmq",
        targetNumber: "+491701234571",
        outcome: "interested",
        status: "completed"
      })
    );

    expect(listed.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq",
          targetNumber: "+491701234571",
          outcome: "interested"
        })
      ])
    );
    expect(sessions.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq",
          targetNumber: "+491701234571",
          attemptCount: 1
        })
      ])
    );
    expect(attempts.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq",
          targetNumber: "+491701234571",
          attemptNumber: 1
        })
      ])
    );
  });

  it("dispatches a live-start call through bullmq and the worker persists telnyx runtime ids", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/calls/live-start",
      payload: {
        projectId: "project_bullmq_live",
        leadId: "lead_bullmq_live",
        targetNumber: "+491778022488",
        agentName: "Closer BullMQ Live",
        instructions: "Queue the live call.",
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

    await new Promise((resolve) => setTimeout(resolve, 150));

    const listed = await app.inject({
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

    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual(
      expect.objectContaining({
        job: expect.objectContaining({
          jobId: expect.any(String)
        }),
        call: expect.objectContaining({
          projectId: "project_bullmq_live",
          targetNumber: "+491778022488",
          status: "queued"
        })
      })
    );

    expect(listed.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq_live",
          targetNumber: "+491778022488",
          status: "queued",
          events: [
            expect.objectContaining({
              callSessionId: "call_session_bullmq_1"
            })
          ]
        })
      ])
    );
    expect(sessions.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq_live",
          providerCallSessionId: "call_session_bullmq_1",
          attemptCount: 1
        })
      ])
    );
    expect(attempts.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq_live",
          providerCallSessionId: "call_session_bullmq_1",
          events: [
            expect.objectContaining({
              eventType: "call_session.created"
            })
          ]
        })
      ])
    );
  });

  it("queues signed telnyx runtime events through bullmq and the worker persists the lifecycle", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    runtimeEnv.TELNYX_PUBLIC_KEY = publicKey
      .export({
        type: "spki",
        format: "pem"
      })
      .toString();

    const initiatedPayload = JSON.stringify({
      data: {
        id: "evt_bullmq_live_1",
        occurred_at: "2026-06-08T10:00:00.000Z",
        event_type: "call.initiated",
        payload: {
          call_control_id: "call_bullmq_live_1",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });
    const answeredPayload = JSON.stringify({
      data: {
        id: "evt_bullmq_live_2",
        occurred_at: "2026-06-08T10:00:05.000Z",
        event_type: "call.answered",
        payload: {
          call_control_id: "call_bullmq_live_1",
          from: "+491111111111",
          to: "+492222222222"
        }
      }
    });
    const completedPayload = JSON.stringify({
      data: {
        id: "evt_bullmq_live_3",
        occurred_at: "2026-06-08T10:00:20.000Z",
        event_type: "call.hangup",
        payload: {
          call_control_id: "call_bullmq_live_1",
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
        "telnyx-signature-ed25519": signTelnyxWebhookPayload(initiatedPayload, privateKey, initiatedTimestamp)
      }
    });

    const answered = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload: answeredPayload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": answeredTimestamp,
        "telnyx-signature-ed25519": signTelnyxWebhookPayload(answeredPayload, privateKey, answeredTimestamp)
      }
    });

    const completed = await app.inject({
      method: "POST",
      url: "/calls/events/telnyx",
      payload: completedPayload,
      headers: {
        "content-type": "application/json",
        "telnyx-timestamp": completedTimestamp,
        "telnyx-signature-ed25519": signTelnyxWebhookPayload(completedPayload, privateKey, completedTimestamp)
      }
    });

    await new Promise((resolve) => setTimeout(resolve, 150));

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

    expect(initiated.statusCode).toBe(202);
    expect(answered.statusCode).toBe(202);
    expect(completed.statusCode).toBe(202);
    expect(initiated.json()).toEqual(
      expect.objectContaining({
        job: expect.objectContaining({
          jobId: expect.any(String)
        }),
        normalized: expect.objectContaining({
          eventId: "evt_bullmq_live_1"
        })
      })
    );
    expect(sessions.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq_runtime",
          providerCallSessionId: "call_bullmq_live_1",
          status: "completed",
          latestOutcome: "unknown"
        })
      ])
    );
    expect(attempts.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq_runtime",
          providerCallSessionId: "call_bullmq_live_1",
          status: "completed",
          outcome: "unknown"
        })
      ])
    );
    expect(calls.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: "project_bullmq_runtime",
          provider: "telnyx",
          status: "completed",
          outcome: "unknown"
        })
      ])
    );
  });

  it("ignores duplicate signed telnyx completed events through bullmq", async () => {
    await callStore.reset();
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    runtimeEnv.TELNYX_PUBLIC_KEY = publicKey
      .export({
        type: "spki",
        format: "pem"
      })
      .toString();

    const payload = JSON.stringify({
      data: {
        id: "evt_bullmq_duplicate_1",
        occurred_at: "2026-06-08T10:00:20.000Z",
        event_type: "call.hangup",
        payload: {
          call_control_id: "call_bullmq_duplicate_1",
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

    await new Promise((resolve) => setTimeout(resolve, 150));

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
});
