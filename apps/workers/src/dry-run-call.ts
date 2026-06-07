import { randomUUID } from "node:crypto";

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

type SimulateDryRunInput = {
  projectId: string;
  leadId?: string;
  provider: "telnyx";
  agentName: string;
  targetNumber: string;
  fromNumber: string;
  workflowIds: string[];
  desiredOutcome: DryRunOutcome;
  leadStatus?: "callback" | "dnc" | "converted" | "failed";
  scheduledCallbackAt?: string;
};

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
