import { z } from "zod";

export const normalizedCallEventSchema = z.object({
  provider: z.literal("telnyx"),
  eventId: z.string().min(1),
  externalEventType: z.string().min(1),
  eventType: z.enum([
    "call_session.created",
    "call_session.answered",
    "call_session.completed",
    "call_session.updated"
  ]),
  occurredAt: z.iso.datetime(),
  callSessionId: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1)
});

export const telnyxWebhookEventSchema = z.object({
  data: z.object({
    id: z.string().min(1),
    occurred_at: z.iso.datetime(),
    event_type: z.string().min(1),
    payload: z.object({
      call_control_id: z.string().min(1),
      from: z.string().min(1),
      to: z.string().min(1)
    })
  })
});
