import { randomUUID } from "node:crypto";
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
