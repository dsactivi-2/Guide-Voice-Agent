import { randomUUID } from "node:crypto";
import { getPrismaClient } from "../../../../packages/db/src/client.js";
import {
  callAttemptRecordSchema,
  callRecordSchema,
  callSessionRecordSchema,
  type CallAttemptRecord,
  type CallRecord,
  type CallSessionRecord
} from "../../../../packages/domain/src/index.js";

export type CallStore = {
  listCalls: () => Promise<CallRecord[]>;
  createCall: (input: Omit<CallRecord, "id">) => Promise<CallRecord>;
  updateCall: (id: string, input: Partial<Omit<CallRecord, "id">>) => Promise<CallRecord | null>;
  listCallSessions: () => Promise<CallSessionRecord[]>;
  createCallSession: (input: Omit<CallSessionRecord, "id">) => Promise<CallSessionRecord>;
  updateCallSession: (id: string, input: Partial<Omit<CallSessionRecord, "id">>) => Promise<CallSessionRecord | null>;
  listCallAttempts: () => Promise<CallAttemptRecord[]>;
  createCallAttempt: (input: Omit<CallAttemptRecord, "id">) => Promise<CallAttemptRecord>;
  updateCallAttempt: (id: string, input: Partial<Omit<CallAttemptRecord, "id">>) => Promise<CallAttemptRecord | null>;
  hasProcessedCarrierEvent: (provider: string, eventId: string) => Promise<boolean>;
  markProcessedCarrierEvent: (input: {
    provider: string;
    eventId: string;
    eventType: string;
    callSessionId: string;
    occurredAt: string;
  }) => Promise<void>;
  reset: () => Promise<void>;
};

export function createMemoryCallStore(): CallStore {
  const items: CallRecord[] = [];
  const sessions: CallSessionRecord[] = [];
  const attempts: CallAttemptRecord[] = [];
  const processedCarrierEvents = new Set<string>();

  return {
    async listCalls() {
      return items.map((item) => callRecordSchema.parse(item));
    },
    async createCall(input) {
      const record = callRecordSchema.parse({
        id: randomUUID(),
        ...input
      });

      items.unshift(record);
      return record;
    },
    async updateCall(id, input) {
      const existingIndex = items.findIndex((item) => item.id === id);
      if (existingIndex < 0) {
        return null;
      }

      const record = callRecordSchema.parse({
        ...items[existingIndex],
        ...input,
        id
      });
      items[existingIndex] = record;
      return record;
    },
    async listCallSessions() {
      return sessions.map((item) => callSessionRecordSchema.parse(item));
    },
    async createCallSession(input) {
      const record = callSessionRecordSchema.parse({
        id: randomUUID(),
        ...input
      });

      sessions.unshift(record);
      return record;
    },
    async updateCallSession(id, input) {
      const existingIndex = sessions.findIndex((item) => item.id === id);
      if (existingIndex < 0) {
        return null;
      }

      const record = callSessionRecordSchema.parse({
        ...sessions[existingIndex],
        ...input,
        id
      });
      sessions[existingIndex] = record;
      return record;
    },
    async listCallAttempts() {
      return attempts.map((item) => callAttemptRecordSchema.parse(item));
    },
    async createCallAttempt(input) {
      const record = callAttemptRecordSchema.parse({
        id: randomUUID(),
        ...input
      });

      attempts.unshift(record);
      return record;
    },
    async updateCallAttempt(id, input) {
      const existingIndex = attempts.findIndex((item) => item.id === id);
      if (existingIndex < 0) {
        return null;
      }

      const record = callAttemptRecordSchema.parse({
        ...attempts[existingIndex],
        ...input,
        id
      });
      attempts[existingIndex] = record;
      return record;
    },
    async hasProcessedCarrierEvent(provider, eventId) {
      return processedCarrierEvents.has(`${provider}:${eventId}`);
    },
    async markProcessedCarrierEvent(input) {
      processedCarrierEvents.add(`${input.provider}:${input.eventId}`);
    },
    async reset() {
      items.length = 0;
      sessions.length = 0;
      attempts.length = 0;
      processedCarrierEvents.clear();
    }
  };
}

export function createPrismaCallStore(): CallStore {
  const prisma = getPrismaClient();

  return {
    async listCalls() {
      const items = await prisma.callRecord.findMany({
        orderBy: {
          createdAt: "desc"
        }
      });

      return items.map((item) =>
        callRecordSchema.parse({
          id: item.id,
          callSessionRecordId: item.callSessionRecordId ?? undefined,
          callAttemptRecordId: item.callAttemptRecordId ?? undefined,
          projectId: item.projectId,
          leadId: item.leadId ?? undefined,
          provider: item.provider,
          agentName: item.agentName,
          targetNumber: item.targetNumber,
          fromNumber: item.fromNumber,
          status: item.status,
          outcome: item.outcome,
          leadStatus: item.leadStatus ?? undefined,
          scheduledCallbackAt: item.scheduledCallbackAt?.toISOString(),
          workflowIds: item.workflowIds,
          events: item.events,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString()
        })
      );
    },
    async createCall(input) {
      const parsed = callRecordSchema.parse({
        id: randomUUID(),
        ...input
      });

      await prisma.callRecord.create({
        data: {
          id: parsed.id,
          callSessionRecordId: parsed.callSessionRecordId,
          callAttemptRecordId: parsed.callAttemptRecordId,
          projectId: parsed.projectId,
          leadId: parsed.leadId,
          provider: parsed.provider,
          agentName: parsed.agentName,
          targetNumber: parsed.targetNumber,
          fromNumber: parsed.fromNumber,
          status: parsed.status,
          outcome: parsed.outcome,
          leadStatus: parsed.leadStatus,
          scheduledCallbackAt: parsed.scheduledCallbackAt ? new Date(parsed.scheduledCallbackAt) : undefined,
          workflowIds: parsed.workflowIds,
          events: parsed.events,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt)
        }
      });

      return parsed;
    },
    async updateCall(id, input) {
      const existing = await prisma.callRecord.findUnique({
        where: {
          id
        }
      });

      if (!existing) {
        return null;
      }

      const parsed = callRecordSchema.parse({
        id,
        callSessionRecordId: existing.callSessionRecordId ?? undefined,
        callAttemptRecordId: existing.callAttemptRecordId ?? undefined,
        projectId: existing.projectId,
        leadId: existing.leadId ?? undefined,
        provider: existing.provider,
        agentName: existing.agentName,
        targetNumber: existing.targetNumber,
        fromNumber: existing.fromNumber,
        status: existing.status,
        outcome: existing.outcome,
        leadStatus: existing.leadStatus ?? undefined,
        scheduledCallbackAt: existing.scheduledCallbackAt?.toISOString(),
        workflowIds: existing.workflowIds,
        events: existing.events as CallRecord["events"],
        createdAt: existing.createdAt.toISOString(),
        updatedAt: existing.updatedAt.toISOString(),
        ...input
      });

      await prisma.callRecord.update({
        where: { id },
        data: {
          callSessionRecordId: parsed.callSessionRecordId,
          callAttemptRecordId: parsed.callAttemptRecordId,
          projectId: parsed.projectId,
          leadId: parsed.leadId,
          provider: parsed.provider,
          agentName: parsed.agentName,
          targetNumber: parsed.targetNumber,
          fromNumber: parsed.fromNumber,
          status: parsed.status,
          outcome: parsed.outcome,
          leadStatus: parsed.leadStatus,
          scheduledCallbackAt: parsed.scheduledCallbackAt ? new Date(parsed.scheduledCallbackAt) : undefined,
          workflowIds: parsed.workflowIds,
          events: parsed.events,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt)
        }
      });

      return parsed;
    },
    async listCallSessions() {
      const items = await prisma.callSessionRecord.findMany({
        orderBy: {
          createdAt: "desc"
        }
      });

      return items.map((item) =>
        callSessionRecordSchema.parse({
          id: item.id,
          projectId: item.projectId,
          leadId: item.leadId ?? undefined,
          provider: item.provider,
          agentName: item.agentName,
          targetNumber: item.targetNumber,
          fromNumber: item.fromNumber,
          status: item.status,
          latestOutcome: item.latestOutcome ?? undefined,
          workflowIds: item.workflowIds,
          providerCallSessionId: item.providerCallSessionId ?? undefined,
          attemptCount: item.attemptCount,
          latestAttemptAt: item.latestAttemptAt?.toISOString(),
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString()
        })
      );
    },
    async createCallSession(input) {
      const parsed = callSessionRecordSchema.parse({
        id: randomUUID(),
        ...input
      });

      await prisma.callSessionRecord.create({
        data: {
          id: parsed.id,
          projectId: parsed.projectId,
          leadId: parsed.leadId,
          provider: parsed.provider,
          agentName: parsed.agentName,
          targetNumber: parsed.targetNumber,
          fromNumber: parsed.fromNumber,
          status: parsed.status,
          latestOutcome: parsed.latestOutcome,
          workflowIds: parsed.workflowIds,
          providerCallSessionId: parsed.providerCallSessionId,
          attemptCount: parsed.attemptCount,
          latestAttemptAt: parsed.latestAttemptAt ? new Date(parsed.latestAttemptAt) : undefined,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt)
        }
      });

      return parsed;
    },
    async updateCallSession(id, input) {
      const existing = await prisma.callSessionRecord.findUnique({
        where: {
          id
        }
      });

      if (!existing) {
        return null;
      }

      const parsed = callSessionRecordSchema.parse({
        id,
        projectId: existing.projectId,
        leadId: existing.leadId ?? undefined,
        provider: existing.provider,
        agentName: existing.agentName,
        targetNumber: existing.targetNumber,
        fromNumber: existing.fromNumber,
        status: existing.status,
        latestOutcome: existing.latestOutcome ?? undefined,
        workflowIds: existing.workflowIds,
        providerCallSessionId: existing.providerCallSessionId ?? undefined,
        attemptCount: existing.attemptCount,
        latestAttemptAt: existing.latestAttemptAt?.toISOString(),
        createdAt: existing.createdAt.toISOString(),
        updatedAt: existing.updatedAt.toISOString(),
        ...input
      });

      await prisma.callSessionRecord.update({
        where: { id },
        data: {
          projectId: parsed.projectId,
          leadId: parsed.leadId,
          provider: parsed.provider,
          agentName: parsed.agentName,
          targetNumber: parsed.targetNumber,
          fromNumber: parsed.fromNumber,
          status: parsed.status,
          latestOutcome: parsed.latestOutcome,
          workflowIds: parsed.workflowIds,
          providerCallSessionId: parsed.providerCallSessionId,
          attemptCount: parsed.attemptCount,
          latestAttemptAt: parsed.latestAttemptAt ? new Date(parsed.latestAttemptAt) : undefined,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt)
        }
      });

      return parsed;
    },
    async listCallAttempts() {
      const items = await prisma.callAttemptRecord.findMany({
        orderBy: {
          createdAt: "desc"
        }
      });

      return items.map((item) =>
        callAttemptRecordSchema.parse({
          id: item.id,
          callSessionRecordId: item.callSessionRecordId,
          attemptNumber: item.attemptNumber,
          projectId: item.projectId,
          leadId: item.leadId ?? undefined,
          provider: item.provider,
          agentName: item.agentName,
          targetNumber: item.targetNumber,
          fromNumber: item.fromNumber,
          status: item.status,
          outcome: item.outcome,
          leadStatus: item.leadStatus ?? undefined,
          scheduledCallbackAt: item.scheduledCallbackAt?.toISOString(),
          workflowIds: item.workflowIds,
          providerCallSessionId: item.providerCallSessionId ?? undefined,
          startedAt: item.startedAt.toISOString(),
          completedAt: item.completedAt?.toISOString(),
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
          events: item.events
        })
      );
    },
    async createCallAttempt(input) {
      const parsed = callAttemptRecordSchema.parse({
        id: randomUUID(),
        ...input
      });

      await prisma.callAttemptRecord.create({
        data: {
          id: parsed.id,
          callSessionRecordId: parsed.callSessionRecordId,
          attemptNumber: parsed.attemptNumber,
          projectId: parsed.projectId,
          leadId: parsed.leadId,
          provider: parsed.provider,
          agentName: parsed.agentName,
          targetNumber: parsed.targetNumber,
          fromNumber: parsed.fromNumber,
          status: parsed.status,
          outcome: parsed.outcome,
          leadStatus: parsed.leadStatus,
          scheduledCallbackAt: parsed.scheduledCallbackAt ? new Date(parsed.scheduledCallbackAt) : undefined,
          workflowIds: parsed.workflowIds,
          providerCallSessionId: parsed.providerCallSessionId,
          startedAt: new Date(parsed.startedAt),
          completedAt: parsed.completedAt ? new Date(parsed.completedAt) : undefined,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt),
          events: parsed.events
        }
      });

      return parsed;
    },
    async updateCallAttempt(id, input) {
      const existing = await prisma.callAttemptRecord.findUnique({
        where: {
          id
        }
      });

      if (!existing) {
        return null;
      }

      const parsed = callAttemptRecordSchema.parse({
        id,
        callSessionRecordId: existing.callSessionRecordId,
        attemptNumber: existing.attemptNumber,
        projectId: existing.projectId,
        leadId: existing.leadId ?? undefined,
        provider: existing.provider,
        agentName: existing.agentName,
        targetNumber: existing.targetNumber,
        fromNumber: existing.fromNumber,
        status: existing.status,
        outcome: existing.outcome,
        leadStatus: existing.leadStatus ?? undefined,
        scheduledCallbackAt: existing.scheduledCallbackAt?.toISOString(),
        workflowIds: existing.workflowIds,
        providerCallSessionId: existing.providerCallSessionId ?? undefined,
        startedAt: existing.startedAt.toISOString(),
        completedAt: existing.completedAt?.toISOString(),
        createdAt: existing.createdAt.toISOString(),
        updatedAt: existing.updatedAt.toISOString(),
        events: existing.events as CallAttemptRecord["events"],
        ...input
      });

      await prisma.callAttemptRecord.update({
        where: { id },
        data: {
          callSessionRecordId: parsed.callSessionRecordId,
          attemptNumber: parsed.attemptNumber,
          projectId: parsed.projectId,
          leadId: parsed.leadId,
          provider: parsed.provider,
          agentName: parsed.agentName,
          targetNumber: parsed.targetNumber,
          fromNumber: parsed.fromNumber,
          status: parsed.status,
          outcome: parsed.outcome,
          leadStatus: parsed.leadStatus,
          scheduledCallbackAt: parsed.scheduledCallbackAt ? new Date(parsed.scheduledCallbackAt) : undefined,
          workflowIds: parsed.workflowIds,
          providerCallSessionId: parsed.providerCallSessionId,
          startedAt: new Date(parsed.startedAt),
          completedAt: parsed.completedAt ? new Date(parsed.completedAt) : undefined,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt),
          events: parsed.events
        }
      });

      return parsed;
    },
    async hasProcessedCarrierEvent(provider, eventId) {
      const existing = await prisma.processedCarrierEventRecord.findUnique({
        where: {
          provider_eventId: {
            provider,
            eventId
          }
        }
      });

      return Boolean(existing);
    },
    async markProcessedCarrierEvent(input) {
      await prisma.processedCarrierEventRecord.upsert({
        where: {
          provider_eventId: {
            provider: input.provider,
            eventId: input.eventId
          }
        },
        create: {
          provider: input.provider,
          eventId: input.eventId,
          eventType: input.eventType,
          callSessionId: input.callSessionId,
          occurredAt: new Date(input.occurredAt)
        },
        update: {
          eventType: input.eventType,
          callSessionId: input.callSessionId,
          occurredAt: new Date(input.occurredAt)
        }
      });
    },
    async reset() {
      await prisma.processedCarrierEventRecord.deleteMany();
      await prisma.callRecord.deleteMany();
      await prisma.callAttemptRecord.deleteMany();
      await prisma.callSessionRecord.deleteMany();
    }
  };
}

let defaultCallStore: CallStore | undefined;

export function getDefaultCallStore() {
  if (defaultCallStore) {
    return defaultCallStore;
  }

  if (process.env.SETTINGS_STORE_DRIVER === "prisma") {
    defaultCallStore = createPrismaCallStore();
    return defaultCallStore;
  }

  defaultCallStore = createMemoryCallStore();
  return defaultCallStore;
}
