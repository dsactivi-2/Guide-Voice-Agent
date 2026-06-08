import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPrismaClient } from "../../packages/db/src/client";
import {
  createPrismaSettingsStore
} from "../../apps/api/src/store/settings-store";
import {
  createPrismaCallStore
} from "../../apps/api/src/store/call-store";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)("voice core prisma stores", () => {
  const prisma = getPrismaClient();
  const settingsStore = createPrismaSettingsStore();
  const callStore = createPrismaCallStore();

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.callRecord.deleteMany();
    await prisma.callAttemptRecord.deleteMany();
    await prisma.callSessionRecord.deleteMany();
    await prisma.providerConfigRecord.deleteMany();
    await prisma.workflowDefinitionRecord.deleteMany();
    await prisma.webhookEndpointRecord.deleteMany();
    await prisma.secretDescriptorRecord.deleteMany();
  });

  it("persists control plane settings in postgres", async () => {
    await settingsStore.saveProviderConfig({
      provider: "telnyx",
      connectionId: "conn_prisma_1",
      outboundVoiceProfileId: "ovp_prisma_1",
      defaultFromNumber: "+491234567890",
      dailySpendLimit: 800,
      concurrentCallLimit: 30
    });

    await settingsStore.saveSecretDescriptor({
      name: "OPENAI_API_KEY",
      scope: "platform",
      value: "sk-prisma"
    });

    await settingsStore.saveWorkflowDefinition({
      id: "wf_prisma_1",
      name: "Prisma Callback",
      scope: "project",
      status: "active",
      trigger: {
        event: "call.no_answer"
      },
      actions: [
        {
          type: "schedule_callback",
          delayMinutes: 20
        }
      ]
    });

    expect(await settingsStore.listProviderConfigs()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          connectionId: "conn_prisma_1"
        })
      ])
    );
    expect(await settingsStore.listSecretDescriptors()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "OPENAI_API_KEY",
          status: "valid"
        })
      ])
    );
    expect(await settingsStore.listWorkflowDefinitions()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "wf_prisma_1"
        })
      ])
    );
  });

  it("persists call records in postgres", async () => {
    const created = await callStore.createCall({
      callSessionRecordId: "session_prisma_1",
      callAttemptRecordId: "attempt_prisma_1",
      projectId: "project_prisma",
      leadId: "lead_prisma",
      provider: "telnyx",
      agentName: "Closer Prisma",
      targetNumber: "+491701234567",
      fromNumber: "+491234567890",
      status: "completed",
      outcome: "interested",
      leadStatus: "converted",
      scheduledCallbackAt: "2026-06-07T12:15:00.000Z",
      workflowIds: ["wf_prisma_1"],
      createdAt: "2026-06-07T12:00:00.000Z",
      updatedAt: "2026-06-07T12:00:00.000Z",
      events: [
        {
          provider: "telnyx",
          eventId: "evt_prisma_1",
          externalEventType: "call.initiated",
          eventType: "call_session.created",
          occurredAt: "2026-06-07T12:00:00.000Z",
          callSessionId: "call_prisma_1",
          from: "+491234567890",
          to: "+491701234567"
        }
      ]
    });

    const listed = await callStore.listCalls();

    expect(created.id).toBeTruthy();
    expect(listed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetNumber: "+491701234567",
          outcome: "interested",
          callSessionRecordId: "session_prisma_1",
          callAttemptRecordId: "attempt_prisma_1",
          leadStatus: "converted"
        })
      ])
    );
  });

  it("persists call session and attempt records in postgres", async () => {
    const session = await callStore.createCallSession({
      projectId: "project_prisma",
      leadId: "lead_prisma",
      provider: "telnyx",
      agentName: "Closer Prisma",
      targetNumber: "+491701234567",
      fromNumber: "+491234567890",
      status: "completed",
      latestOutcome: "interested",
      workflowIds: ["wf_prisma_1"],
      providerCallSessionId: "call_prisma_external_1",
      attemptCount: 1,
      latestAttemptAt: "2026-06-07T12:00:00.000Z",
      createdAt: "2026-06-07T12:00:00.000Z",
      updatedAt: "2026-06-07T12:00:00.000Z"
    });

    const attempt = await callStore.createCallAttempt({
      callSessionRecordId: session.id,
      attemptNumber: 1,
      projectId: "project_prisma",
      leadId: "lead_prisma",
      provider: "telnyx",
      agentName: "Closer Prisma",
      targetNumber: "+491701234567",
      fromNumber: "+491234567890",
      status: "completed",
      outcome: "interested",
      workflowIds: ["wf_prisma_1"],
      providerCallSessionId: "call_prisma_external_1",
      startedAt: "2026-06-07T12:00:00.000Z",
      completedAt: "2026-06-07T12:00:00.000Z",
      createdAt: "2026-06-07T12:00:00.000Z",
      updatedAt: "2026-06-07T12:00:00.000Z",
      events: [
        {
          provider: "telnyx",
          eventId: "evt_prisma_attempt_1",
          externalEventType: "call.initiated",
          eventType: "call_session.created",
          occurredAt: "2026-06-07T12:00:00.000Z",
          callSessionId: "call_prisma_external_1",
          from: "+491234567890",
          to: "+491701234567"
        }
      ]
    });

    const sessions = await callStore.listCallSessions();
    const attempts = await callStore.listCallAttempts();

    expect(session.id).toBeTruthy();
    expect(attempt.id).toBeTruthy();
    expect(sessions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetNumber: "+491701234567",
          providerCallSessionId: "call_prisma_external_1"
        })
      ])
    );
    expect(attempts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          callSessionRecordId: session.id,
          attemptNumber: 1,
          outcome: "interested"
        })
      ])
    );
  });
});
