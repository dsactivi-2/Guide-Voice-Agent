import { z } from "zod";

export const callOutcomeSchema = z.enum([
  "unknown",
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
  callSessionRecordId: z.string().min(1).optional(),
  callAttemptRecordId: z.string().min(1).optional(),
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
  events: z.array(normalizedCallEventSchema)
});

export const callSessionRecordSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  leadId: z.string().min(1).optional(),
  provider: z.literal("telnyx"),
  agentName: z.string().min(1),
  targetNumber: z.string().min(1),
  fromNumber: z.string().min(1),
  status: callStatusSchema,
  latestOutcome: callOutcomeSchema.optional(),
  workflowIds: z.array(z.string().min(1)),
  providerCallSessionId: z.string().min(1).optional(),
  attemptCount: z.number().int().positive(),
  latestAttemptAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});

export const callAttemptRecordSchema = z.object({
  id: z.string().min(1),
  callSessionRecordId: z.string().min(1),
  attemptNumber: z.number().int().positive(),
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
  providerCallSessionId: z.string().min(1).optional(),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  events: z.array(normalizedCallEventSchema)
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
  desiredOutcome: z.enum(["interested", "no_answer", "dnc", "callback_requested", "error"])
});

export const liveCallStartRequestSchema = z.object({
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
  })
});

export const dryRunCallJobSchema = z.object({
  projectId: z.string().min(1),
  leadId: z.string().min(1).optional(),
  provider: z.literal("telnyx"),
  agentName: z.string().min(1),
  targetNumber: z.string().min(1),
  fromNumber: z.string().min(1),
  workflowIds: z.array(z.string().min(1)),
  desiredOutcome: z.enum(["interested", "no_answer", "dnc", "callback_requested", "error"]),
  leadStatus: z.enum(["callback", "dnc", "converted", "failed"]).optional(),
  scheduledCallbackAt: z.iso.datetime().optional()
});

export const liveCallStartJobSchema = z.object({
  sessionRecordId: z.string().min(1),
  attemptRecordId: z.string().min(1),
  callRecordId: z.string().min(1),
  projectId: z.string().min(1),
  leadId: z.string().min(1).optional(),
  provider: z.literal("telnyx"),
  agentName: z.string().min(1),
  instructions: z.string().min(1),
  targetNumber: z.string().min(1),
  fromNumber: z.string().min(1),
  runtimeConfig: z.object({
    provider: z.literal("openai"),
    model: z.string().min(1),
    voice: z.string().min(1),
    transport: z.enum(["sip", "websocket"]),
    language: z.literal("de"),
    promptVersion: z.string().min(1),
    toolNames: z.array(z.string().min(1)).min(1)
  }),
  connectionId: z.string().min(1),
  webhookUrl: z.url().optional(),
  workflowIds: z.array(z.string().min(1))
});

export const telnyxRuntimeEventJobSchema = normalizedCallEventSchema.extend({
  fallbackProjectId: z.string().min(1).optional(),
  fallbackLeadId: z.string().min(1).optional(),
  fallbackAgentName: z.string().min(1).optional(),
  fallbackWorkflowIds: z.array(z.string().min(1)).optional()
});

export const queuedRuntimeJobResponseSchema = z.object({
  jobId: z.string().min(1)
});

export type NormalizedCallEvent = z.infer<typeof normalizedCallEventSchema>;
export type CallRecord = z.infer<typeof callRecordSchema>;
export type CallSessionRecord = z.infer<typeof callSessionRecordSchema>;
export type CallAttemptRecord = z.infer<typeof callAttemptRecordSchema>;
export type CallTestConsoleRequest = z.infer<typeof callTestConsoleRequestSchema>;
export type LiveCallStartRequest = z.infer<typeof liveCallStartRequestSchema>;
export type DryRunCallJob = z.infer<typeof dryRunCallJobSchema>;
export type LiveCallStartJob = z.infer<typeof liveCallStartJobSchema>;
export type TelnyxRuntimeEventJob = z.infer<typeof telnyxRuntimeEventJobSchema>;
export type QueuedRuntimeJobResponse = z.infer<typeof queuedRuntimeJobResponseSchema>;
