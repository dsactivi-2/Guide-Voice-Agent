import { randomUUID } from "node:crypto";
import { getPrismaClient } from "../../../../packages/db/src/client.js";
import {
  callRecordSchema,
  type CallRecord
} from "../../../../packages/domain/src/index.js";

export type CallStore = {
  listCalls: () => Promise<CallRecord[]>;
  createCall: (input: Omit<CallRecord, "id">) => Promise<CallRecord>;
  reset: () => Promise<void>;
};

export function createMemoryCallStore(): CallStore {
  const items: CallRecord[] = [];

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
    async reset() {
      items.length = 0;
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
          projectId: item.projectId,
          leadId: item.leadId ?? undefined,
          provider: item.provider,
          agentName: item.agentName,
          targetNumber: item.targetNumber,
          fromNumber: item.fromNumber,
          status: item.status,
          outcome: item.outcome,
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
          projectId: parsed.projectId,
          leadId: parsed.leadId,
          provider: parsed.provider,
          agentName: parsed.agentName,
          targetNumber: parsed.targetNumber,
          fromNumber: parsed.fromNumber,
          status: parsed.status,
          outcome: parsed.outcome,
          workflowIds: parsed.workflowIds,
          events: parsed.events,
          createdAt: new Date(parsed.createdAt),
          updatedAt: new Date(parsed.updatedAt)
        }
      });

      return parsed;
    },
    async reset() {
      await prisma.callRecord.deleteMany();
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
