import type { CallStore } from "../../api/src/store/call-store.js";
import { dialTelnyxLiveCall, type TelnyxDialResult } from "../../api/src/telnyx-live-call.js";
import {
  liveCallStartJobSchema,
  type CallAttemptRecord,
  type CallRecord,
  type CallSessionRecord,
  type LiveCallStartJob,
  type NormalizedCallEvent
} from "../../../packages/domain/src/index.js";

type FetchLike = typeof fetch;

export type ProcessedLiveCallStart = {
  dialed: TelnyxDialResult;
  session: CallSessionRecord;
  attempt: CallAttemptRecord;
  call: CallRecord;
};

type LiveStartRuntime = {
  apiKey: string;
};

function buildCreatedEvent(input: LiveCallStartJob, dialed: TelnyxDialResult, occurredAt: string): NormalizedCallEvent {
  return {
    provider: "telnyx",
    eventId: dialed.callControlId,
    externalEventType: "call.initiated",
    eventType: "call_session.created",
    occurredAt,
    callSessionId: dialed.callSessionId,
    from: input.fromNumber,
    to: input.targetNumber
  };
}

export async function processLiveCallStartJob(
  input: LiveCallStartJob,
  runtime: LiveStartRuntime,
  callStore: CallStore,
  fetchImpl: FetchLike = fetch
): Promise<ProcessedLiveCallStart> {
  const parsed = liveCallStartJobSchema.parse(input);
  const dialed = await dialTelnyxLiveCall(
    {
      projectId: parsed.projectId,
      leadId: parsed.leadId,
      targetNumber: parsed.targetNumber,
      agentName: parsed.agentName,
      instructions: parsed.instructions,
      runtimeConfig: parsed.runtimeConfig
    },
    {
      apiKey: runtime.apiKey,
      connectionId: parsed.connectionId,
      fromNumber: parsed.fromNumber,
      workflowIds: parsed.workflowIds,
      webhookUrl: parsed.webhookUrl
    },
    fetchImpl
  );

  const now = new Date().toISOString();
  const createdEvent = buildCreatedEvent(parsed, dialed, now);

  const session = await callStore.updateCallSession(parsed.sessionRecordId, {
    providerCallSessionId: dialed.callSessionId,
    latestAttemptAt: now,
    updatedAt: now
  });
  const attempt = await callStore.updateCallAttempt(parsed.attemptRecordId, {
    providerCallSessionId: dialed.callSessionId,
    updatedAt: now,
    events: [createdEvent]
  });
  const call = await callStore.updateCall(parsed.callRecordId, {
    updatedAt: now,
    events: [createdEvent]
  });

  if (!session || !attempt || !call) {
    throw new Error("live_start_persist_failed");
  }

  return {
    dialed,
    session,
    attempt,
    call
  };
}
