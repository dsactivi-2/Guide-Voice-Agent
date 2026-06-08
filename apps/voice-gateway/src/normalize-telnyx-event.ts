import {
  normalizedCallEventSchema,
  telnyxWebhookEventSchema,
  type NormalizedCallEvent
} from "../../../packages/domain/src/index.js";

const telnyxEventMap = {
  "call.initiated": "call_session.created",
  "call.answered": "call_session.answered",
  "call.hangup": "call_session.completed"
} as const satisfies Record<string, string>;

export function normalizeTelnyxEvent(input: unknown): NormalizedCallEvent {
  const parsed = telnyxWebhookEventSchema.parse(input);
  const canonicalEventType =
    telnyxEventMap[parsed.data.event_type as keyof typeof telnyxEventMap] ?? "call_session.updated";

  return normalizedCallEventSchema.parse({
    provider: "telnyx",
    eventId: parsed.data.id,
    externalEventType: parsed.data.event_type,
    eventType: canonicalEventType,
    occurredAt: parsed.data.occurred_at,
    callSessionId: parsed.data.payload.call_control_id,
    from: parsed.data.payload.from,
    to: parsed.data.payload.to
  });
}
