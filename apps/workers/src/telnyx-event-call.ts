import type { CallStore } from "../../api/src/store/call-store.js";
import {
  telnyxRuntimeEventJobSchema,
  type CallAttemptRecord,
  type CallRecord,
  type CallSessionRecord,
  type NormalizedCallEvent,
  type TelnyxRuntimeEventJob
} from "../../../packages/domain/src/index.js";

function mapTelnyxEventToStatus(eventType: NormalizedCallEvent["eventType"]) {
  switch (eventType) {
    case "call_session.created":
      return "queued" as const;
    case "call_session.answered":
    case "call_session.updated":
      return "in_progress" as const;
    case "call_session.completed":
    default:
      return "completed" as const;
  }
}

export type ProcessedTelnyxRuntimeEvent = {
  session: CallSessionRecord;
  attempt: CallAttemptRecord | null;
  call: CallRecord | null;
};

export async function processTelnyxRuntimeEventJob(
  input: TelnyxRuntimeEventJob,
  callStore: CallStore
): Promise<ProcessedTelnyxRuntimeEvent> {
  const event = telnyxRuntimeEventJobSchema.parse(input);
  if (await callStore.hasProcessedCarrierEvent(event.provider, event.eventId)) {
    const sessions = await callStore.listCallSessions();
    const attempts = await callStore.listCallAttempts();
    const calls = await callStore.listCalls();
    const session = sessions.find((item) => item.providerCallSessionId === event.callSessionId);
    const attempt = attempts.find((item) => item.providerCallSessionId === event.callSessionId) ?? null;
    const call = calls.find((item) => item.callSessionRecordId === session?.id) ?? null;

    if (!session) {
      throw new Error("duplicate_event_without_session");
    }

    return {
      session,
      attempt,
      call
    };
  }

  const sessions = await callStore.listCallSessions();
  const existingSession = sessions.find((item) => item.providerCallSessionId === event.callSessionId);
  const status = mapTelnyxEventToStatus(event.eventType);
  const now = event.occurredAt;

  if (!existingSession) {
    if (!event.fallbackProjectId) {
      throw new Error("unmatched_telnyx_runtime_event");
    }

    const createdSession = await callStore.createCallSession({
      projectId: event.fallbackProjectId,
      leadId: event.fallbackLeadId,
      provider: "telnyx",
      agentName: event.fallbackAgentName ?? "Live Runtime",
      targetNumber: event.to,
      fromNumber: event.from,
      status,
      latestOutcome: event.eventType === "call_session.completed" ? "unknown" : undefined,
      workflowIds: event.fallbackWorkflowIds ?? [],
      providerCallSessionId: event.callSessionId,
      attemptCount: 1,
      latestAttemptAt: now,
      createdAt: now,
      updatedAt: now
    });

    if (!createdSession) {
      throw new Error("call_session_persist_failed");
    }

    const attempt =
      event.eventType === "call_session.completed"
        ? await callStore.createCallAttempt({
            callSessionRecordId: createdSession.id,
            attemptNumber: createdSession.attemptCount,
            projectId: createdSession.projectId,
            leadId: createdSession.leadId,
            provider: "telnyx",
            agentName: createdSession.agentName,
            targetNumber: createdSession.targetNumber,
            fromNumber: createdSession.fromNumber,
            status: "completed",
            outcome: "unknown",
            workflowIds: createdSession.workflowIds,
            providerCallSessionId: event.callSessionId,
            startedAt: createdSession.createdAt,
            completedAt: now,
            createdAt: createdSession.createdAt,
            updatedAt: now,
            events: [event]
          })
        : null;

    const call =
      event.eventType === "call_session.completed" && attempt
        ? await callStore.createCall({
            callSessionRecordId: createdSession.id,
            callAttemptRecordId: attempt.id,
            projectId: createdSession.projectId,
            leadId: createdSession.leadId,
            provider: "telnyx",
            agentName: createdSession.agentName,
            targetNumber: createdSession.targetNumber,
            fromNumber: createdSession.fromNumber,
            status: "completed",
            outcome: "unknown",
            workflowIds: createdSession.workflowIds,
            createdAt: createdSession.createdAt,
            updatedAt: now,
            events: [event]
          })
        : null;

    await callStore.markProcessedCarrierEvent({
      provider: event.provider,
      eventId: event.eventId,
      eventType: event.eventType,
      callSessionId: event.callSessionId,
      occurredAt: event.occurredAt
    });

    return {
      session: createdSession,
      attempt,
      call
    };
  }

  const session = await callStore.updateCallSession(existingSession.id, {
    status,
    latestOutcome: event.eventType === "call_session.completed" ? "unknown" : existingSession.latestOutcome,
    latestAttemptAt: now,
    updatedAt: now
  });

  if (!session) {
    throw new Error("call_session_persist_failed");
  }

  if (event.eventType !== "call_session.completed") {
    return {
      session,
      attempt: null,
      call: null
    };
  }

  const attempts = await callStore.listCallAttempts();
  const existingAttempt = attempts.find((item) => item.providerCallSessionId === event.callSessionId);
  const attempt =
    existingAttempt ??
    (await callStore.createCallAttempt({
      callSessionRecordId: session.id,
      attemptNumber: session.attemptCount,
      projectId: session.projectId,
      provider: "telnyx",
      agentName: session.agentName,
      targetNumber: session.targetNumber,
      fromNumber: session.fromNumber,
      status: "completed",
      outcome: "unknown",
      workflowIds: session.workflowIds,
      providerCallSessionId: event.callSessionId,
      startedAt: session.createdAt,
      completedAt: now,
      createdAt: session.createdAt,
      updatedAt: now,
      events: [event]
    }));

  const calls = await callStore.listCalls();
  const existingCall = calls.find((item) => item.callSessionRecordId === session.id);
  const call =
    existingCall
      ? await callStore.updateCall(existingCall.id, {
          status: "completed",
          outcome: "unknown",
          updatedAt: now,
          events: [...existingCall.events, event]
        })
      : await callStore.createCall({
          callSessionRecordId: session.id,
          callAttemptRecordId: attempt.id,
          projectId: session.projectId,
          provider: "telnyx",
          agentName: session.agentName,
          targetNumber: session.targetNumber,
          fromNumber: session.fromNumber,
          status: "completed",
          outcome: "unknown",
          workflowIds: session.workflowIds,
          createdAt: session.createdAt,
          updatedAt: now,
          events: [event]
        });

  await callStore.markProcessedCarrierEvent({
    provider: event.provider,
    eventId: event.eventId,
    eventType: event.eventType,
    callSessionId: event.callSessionId,
    occurredAt: event.occurredAt
  });

  return {
    session,
    attempt,
    call
  };
}
