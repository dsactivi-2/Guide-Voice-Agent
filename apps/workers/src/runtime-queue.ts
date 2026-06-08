import { Queue, QueueEvents, Worker, type JobsOptions } from "bullmq";
import type { CallStore } from "../../api/src/store/call-store.js";
import type { SettingsStore } from "../../api/src/store/settings-store.js";
import { buildEffectiveRuntimeEnv } from "../../api/src/runtime-env.js";
import type { RuntimeSecretResolver } from "../../api/src/secret-resolver.js";
import {
  callRecordSchema,
  dryRunCallJobSchema,
  liveCallStartJobSchema,
  queuedRuntimeJobResponseSchema,
  telnyxRuntimeEventJobSchema,
  type CallRecord,
  type DryRunCallJob,
  type LiveCallStartJob,
  type QueuedRuntimeJobResponse,
  type TelnyxRuntimeEventJob
} from "../../../packages/domain/src/index.js";
import { processDryRunCallJob } from "./dry-run-call.js";
import { processLiveCallStartJob } from "./live-start-call.js";
import { processTelnyxRuntimeEventJob } from "./telnyx-event-call.js";

const DRY_RUN_QUEUE_NAME = "voicesales-dry-run-calls";
const DRY_RUN_JOB_NAME = "dry-run-call";
const LIVE_START_QUEUE_NAME = "voicesales-live-start-calls";
const LIVE_START_JOB_NAME = "live-start-call";
const TELNYX_EVENT_QUEUE_NAME = "voicesales-telnyx-events";
const TELNYX_EVENT_JOB_NAME = "telnyx-event";

type BullmqConnectionOptions = {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
  maxRetriesPerRequest: null;
};

export type CallDispatch = {
  driver: "memory" | "bullmq";
  dispatchDryRunCall: (input: DryRunCallJob) => Promise<CallRecord>;
  dispatchLiveCallStart: (input: LiveCallStartJob) => Promise<QueuedRuntimeJobResponse>;
  dispatchTelnyxRuntimeEvent: (input: TelnyxRuntimeEventJob) => Promise<QueuedRuntimeJobResponse>;
  close: () => Promise<void>;
};

type RuntimeQueueSecretOptions = {
  resolveSecretReference?: RuntimeSecretResolver;
};

function buildRedisConnection(input: Record<string, string | undefined> = process.env): BullmqConnectionOptions {
  const redisUrlValue = input.REDIS_URL;

  if (!redisUrlValue) {
    throw new Error("missing_redis_url_for_bullmq");
  }

  const redisUrl = new URL(redisUrlValue);
  return {
    host: redisUrl.hostname,
    port: Number(redisUrl.port || "6379"),
    username: redisUrl.username || undefined,
    password: redisUrl.password || undefined,
    db: redisUrl.pathname && redisUrl.pathname !== "/" ? Number(redisUrl.pathname.slice(1)) : undefined,
    tls: redisUrl.protocol === "rediss:" ? {} : undefined,
    maxRetriesPerRequest: null
  };
}

function getDispatchDriver(input: Record<string, string | undefined> = process.env) {
  return input.CALL_RUNTIME_DRIVER === "bullmq" ? "bullmq" : "memory";
}

function getBullmqJobOptions(): JobsOptions {
  return {
    removeOnComplete: 100,
    removeOnFail: 100
  };
}

function waitForJobResult(
  queueEvents: QueueEvents,
  jobId: string,
  timeoutMs = 15_000
): Promise<CallRecord> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      queueEvents.off("completed", onCompleted);
      queueEvents.off("failed", onFailed);
      reject(new Error(`dry_run_job_timeout:${jobId}`));
    }, timeoutMs);

    const onCompleted = ({
      jobId: completedJobId,
      returnvalue
    }: {
      jobId: string;
      returnvalue: unknown;
    }) => {
      if (completedJobId !== jobId) {
        return;
      }

      clearTimeout(timeout);
      queueEvents.off("completed", onCompleted);
      queueEvents.off("failed", onFailed);
      resolve(callRecordSchema.parse(returnvalue));
    };

    const onFailed = ({
      jobId: failedJobId,
      failedReason
    }: {
      jobId: string;
      failedReason?: string;
    }) => {
      if (failedJobId !== jobId) {
        return;
      }

      clearTimeout(timeout);
      queueEvents.off("completed", onCompleted);
      queueEvents.off("failed", onFailed);
      reject(new Error(failedReason ?? `dry_run_job_failed:${jobId}`));
    };

    queueEvents.on("completed", onCompleted);
    queueEvents.on("failed", onFailed);
  });
}

export function createMemoryCallDispatch(
  callStore: CallStore,
  settingsStore: SettingsStore,
  envInput: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  options: RuntimeQueueSecretOptions = {}
): CallDispatch {
  return {
    driver: "memory",
    async dispatchDryRunCall(input) {
      return processDryRunCallJob(dryRunCallJobSchema.parse(input), callStore);
    },
    async dispatchLiveCallStart(input) {
      const runtimeEnv = await buildEffectiveRuntimeEnv(envInput, settingsStore, {
        resolveSecretReference: options.resolveSecretReference
      });
      await processLiveCallStartJob(liveCallStartJobSchema.parse(input), {
        apiKey: runtimeEnv.TELNYX_API_KEY?.trim() ?? ""
      }, callStore, fetchImpl);
      return queuedRuntimeJobResponseSchema.parse({
        jobId: `memory:${input.callRecordId}`
      });
    },
    async dispatchTelnyxRuntimeEvent(input) {
      await processTelnyxRuntimeEventJob(telnyxRuntimeEventJobSchema.parse(input), callStore);
      return queuedRuntimeJobResponseSchema.parse({
        jobId: `memory:${input.eventId}`
      });
    },
    async close() {}
  };
}

export function createBullmqCallDispatch(input: Record<string, string | undefined> = process.env): CallDispatch {
  const connection = buildRedisConnection(input);
  const queue = new Queue<DryRunCallJob, CallRecord>(DRY_RUN_QUEUE_NAME, {
    connection
  });
  const liveStartQueue = new Queue<LiveCallStartJob, QueuedRuntimeJobResponse>(LIVE_START_QUEUE_NAME, {
    connection
  });
  const telnyxEventQueue = new Queue<TelnyxRuntimeEventJob, QueuedRuntimeJobResponse>(TELNYX_EVENT_QUEUE_NAME, {
    connection
  });
  const queueEvents = new QueueEvents(DRY_RUN_QUEUE_NAME, {
    connection
  });
  const liveStartQueueEvents = new QueueEvents(LIVE_START_QUEUE_NAME, {
    connection
  });
  const telnyxEventQueueEvents = new QueueEvents(TELNYX_EVENT_QUEUE_NAME, {
    connection
  });
  let queueReady: Promise<void> | undefined;

  async function ensureReady() {
    queueReady ??= Promise.all([
      queue.waitUntilReady(),
      liveStartQueue.waitUntilReady(),
      telnyxEventQueue.waitUntilReady(),
      queueEvents.waitUntilReady(),
      liveStartQueueEvents.waitUntilReady(),
      telnyxEventQueueEvents.waitUntilReady()
    ]).then(() => undefined);
    return queueReady;
  }

  return {
    driver: "bullmq",
    async dispatchDryRunCall(input) {
      await ensureReady();
      const job = await queue.add(DRY_RUN_JOB_NAME, dryRunCallJobSchema.parse(input), getBullmqJobOptions());
      return waitForJobResult(queueEvents, String(job.id));
    },
    async dispatchLiveCallStart(input) {
      await ensureReady();
      const job = await liveStartQueue.add(
        LIVE_START_JOB_NAME,
        liveCallStartJobSchema.parse(input),
        getBullmqJobOptions()
      );
      return queuedRuntimeJobResponseSchema.parse({
        jobId: String(job.id)
      });
    },
    async dispatchTelnyxRuntimeEvent(input) {
      await ensureReady();
      const job = await telnyxEventQueue.add(
        TELNYX_EVENT_JOB_NAME,
        telnyxRuntimeEventJobSchema.parse(input),
        getBullmqJobOptions()
      );
      return queuedRuntimeJobResponseSchema.parse({
        jobId: String(job.id)
      });
    },
    async close() {
      await Promise.all([
        queue.close(),
        liveStartQueue.close(),
        telnyxEventQueue.close(),
        queueEvents.close(),
        liveStartQueueEvents.close(),
        telnyxEventQueueEvents.close()
      ]);
    }
  };
}

export function createCallDispatch(
  callStore: CallStore,
  settingsStore: SettingsStore,
  input: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  options: RuntimeQueueSecretOptions = {}
) {
  if (getDispatchDriver(input) === "bullmq") {
    return createBullmqCallDispatch(input);
  }

  return createMemoryCallDispatch(callStore, settingsStore, input, fetchImpl, options);
}

export function registerBullmqDryRunWorker(
  callStore: CallStore,
  input: Record<string, string | undefined> = process.env
) {
  const connection = buildRedisConnection(input);
  return new Worker<DryRunCallJob, CallRecord>(
    DRY_RUN_QUEUE_NAME,
    async (job) => processDryRunCallJob(dryRunCallJobSchema.parse(job.data), callStore),
    {
      connection
    }
  );
}

export function registerBullmqLiveStartWorker(
  callStore: CallStore,
  settingsStore: SettingsStore,
  input: Record<string, string | undefined> = process.env,
  options: RuntimeQueueSecretOptions = {}
) {
  const connection = buildRedisConnection(input);
  return new Worker<LiveCallStartJob, QueuedRuntimeJobResponse>(
    LIVE_START_QUEUE_NAME,
    async (job) => {
      const runtimeEnv = await buildEffectiveRuntimeEnv(input, settingsStore, {
        resolveSecretReference: options.resolveSecretReference
      });
      await processLiveCallStartJob(
        liveCallStartJobSchema.parse(job.data),
        {
          apiKey: runtimeEnv.TELNYX_API_KEY?.trim() ?? ""
        },
        callStore
      );
      return queuedRuntimeJobResponseSchema.parse({
        jobId: String(job.id)
      });
    },
    {
      connection
    }
  );
}

export function registerBullmqTelnyxEventWorker(
  callStore: CallStore,
  input: Record<string, string | undefined> = process.env
) {
  const connection = buildRedisConnection(input);
  return new Worker<TelnyxRuntimeEventJob, QueuedRuntimeJobResponse>(
    TELNYX_EVENT_QUEUE_NAME,
    async (job) => {
      await processTelnyxRuntimeEventJob(
        telnyxRuntimeEventJobSchema.parse(job.data),
        callStore
      );
      return queuedRuntimeJobResponseSchema.parse({
        jobId: String(job.id)
      });
    },
    {
      connection
    }
  );
}
