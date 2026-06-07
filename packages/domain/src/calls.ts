import { z } from "zod";

export const callOutcomeSchema = z.enum([
  "interested",
  "no_answer",
  "dnc",
  "callback_requested",
  "error"
]);

export const callStatusSchema = z.enum(["queued", "in_progress", "completed", "failed"]);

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

export const callRecordSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  leadId: z.string().min(1).optional(),
  provider: z.literal("telnyx"),
  agentName: z.string().min(1),
  targetNumber: z.string().min(1),
  fromNumber: z.string().min(1),
  status: callStatusSchema,
  outcome: callOutcomeSchema,
  leadStatus: z.enum(["callback", "dnc", "converted", "failed"]).optional(),
  scheduledCallbackAt: z.iso.datetime().optional(),
  workflowIds: z.array(z.string().min(1)),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  events: z.array(normalizedCallEventSchema).min(1)
});

export const callTestConsoleRequestSchema = z.object({
  projectId: z.string().min(1),
  leadId: z.string().min(1).optional(),
  targetNumber: z.string().min(1),
  agentName: z.string().min(1),
  instructions: z.string().min(1),
  runtimeConfig: z.object({
    provider: z.literal("openai"),
    model: z.string().min(1),
    voice: z.string().min(1),
    transport: z.enum(["sip", "websocket"]),
    language: z.literal("de"),
    promptVersion: z.string().min(1),
    toolNames: z.array(z.string().min(1)).min(1)
  }),
  desiredOutcome: callOutcomeSchema
});

export type NormalizedCallEvent = z.infer<typeof normalizedCallEventSchema>;
export type CallRecord = z.infer<typeof callRecordSchema>;
export type CallTestConsoleRequest = z.infer<typeof callTestConsoleRequestSchema>;
