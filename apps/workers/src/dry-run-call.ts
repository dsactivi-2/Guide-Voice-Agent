import { randomUUID } from "node:crypto";
import type { CallStore } from "../../api/src/store/call-store.js";
import {
  dryRunCallJobSchema,
  type CallRecord,
  type DryRunCallJob
} from "../../../packages/domain/src/index.js";

type DryRunOutcome = "interested" | "no_answer" | "dnc" | "callback_requested" | "error";

type DryRunEvent = {
  provider: "telnyx";
  eventId: string;
  externalEventType: string;
  eventType: "call_session.created" | "call_session.completed";
  occurredAt: string;
  callSessionId: string;
  from: string;
  to: string;
};

type DryRunCallRecord = {
  projectId: string;
  leadId?: string;
  provider: "telnyx";
  agentName: string;
  targetNumber: string;
  fromNumber: string;
  status: "completed" | "failed";
  outcome: DryRunOutcome;
  leadStatus?: "callback" | "dnc" | "converted" | "failed";
  scheduledCallbackAt?: string;
  workflowIds: string[];
  createdAt: string;
  updatedAt: string;
  events: DryRunEvent[];
};

type SimulateDryRunInput = DryRunCallJob;

function mapOutcomeToExternalEvent(outcome: string) {
  switch (outcome) {
    case "no_answer":
      return "call.hangup";
    case "dnc":
      return "call.hangup";
    case "callback_requested":
      return "call.hangup";
    case "error":
      return "call.hangup";
    default:
      return "call.hangup";
  }
}

export function simulateDryRunCall(input: SimulateDryRunInput): DryRunCallRecord {
  dryRunCallJobSchema.parse(input);
  const outcome = input.desiredOutcome;
  const now = new Date().toISOString();
  const sessionId = `call_${randomUUID()}`;
  const createdEvent: DryRunEvent = {
    provider: "telnyx",
    eventId: `evt_${randomUUID()}`,
    externalEventType: "call.initiated",
    eventType: "call_session.created",
    occurredAt: now,
    callSessionId: sessionId,
    from: input.fromNumber,
    to: input.targetNumber
  };
  const completedEvent: DryRunEvent = {
    provider: "telnyx",
    eventId: `evt_${randomUUID()}`,
    externalEventType: mapOutcomeToExternalEvent(outcome),
    eventType: "call_session.completed",
    occurredAt: now,
    callSessionId: sessionId,
    from: input.fromNumber,
    to: input.targetNumber
  };

  return {
    projectId: input.projectId,
    leadId: input.leadId,
    provider: input.provider,
    agentName: input.agentName,
    targetNumber: input.targetNumber,
    fromNumber: input.fromNumber,
    status: outcome === "error" ? "failed" : "completed",
    outcome,
    leadStatus: input.leadStatus,
    scheduledCallbackAt: input.scheduledCallbackAt,
    workflowIds: input.workflowIds,
    createdAt: now,
    updatedAt: now,
    events: [createdEvent, completedEvent]
  };
}

export async function processDryRunCallJob(input: DryRunCallJob, callStore: CallStore): Promise<CallRecord> {
  const simulated = simulateDryRunCall(input);
  const providerCallSessionId = simulated.events[0]?.callSessionId;
  const session = await callStore.createCallSession({
    projectId: simulated.projectId,
    leadId: simulated.leadId,
    provider: simulated.provider,
    agentName: simulated.agentName,
    targetNumber: simulated.targetNumber,
    fromNumber: simulated.fromNumber,
    status: simulated.status,
    latestOutcome: simulated.outcome,
    workflowIds: simulated.workflowIds,
    providerCallSessionId,
    attemptCount: 1,
    latestAttemptAt: simulated.updatedAt,
    createdAt: simulated.createdAt,
    updatedAt: simulated.updatedAt
  });

  const attempt = await callStore.createCallAttempt({
    callSessionRecordId: session.id,
    attemptNumber: 1,
    projectId: simulated.projectId,
    leadId: simulated.leadId,
    provider: simulated.provider,
    agentName: simulated.agentName,
    targetNumber: simulated.targetNumber,
    fromNumber: simulated.fromNumber,
    status: simulated.status,
    outcome: simulated.outcome,
    leadStatus: simulated.leadStatus,
    scheduledCallbackAt: simulated.scheduledCallbackAt,
    workflowIds: simulated.workflowIds,
    providerCallSessionId,
    startedAt: simulated.createdAt,
    completedAt: simulated.updatedAt,
    createdAt: simulated.createdAt,
    updatedAt: simulated.updatedAt,
    events: simulated.events
  });

  return callStore.createCall({
    ...simulated,
    callSessionRecordId: session.id,
    callAttemptRecordId: attempt.id
  });
}
