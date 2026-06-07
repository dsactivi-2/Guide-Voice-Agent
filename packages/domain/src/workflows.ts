import { z } from "zod";

export const workflowScopeSchema = z.enum(["platform", "project"]);
export const workflowStatusSchema = z.enum(["draft", "active", "paused", "failed"]);
export const workflowTriggerEventSchema = z.enum([
  "call.no_answer",
  "call.interested",
  "call.dnc",
  "call.error",
  "call.completed",
  "call.closed_won",
  "call.callback_requested"
]);

export const workflowTriggerSchema = z.object({
  event: workflowTriggerEventSchema
});

export const scheduleCallbackActionSchema = z.object({
  type: z.literal("schedule_callback"),
  delayMinutes: z.number().int().positive()
});

export const markDncActionSchema = z.object({
  type: z.literal("mark_dnc")
});

export const deliverWebhookActionSchema = z.object({
  type: z.literal("deliver_webhook"),
  endpointId: z.string().min(1)
});

export const setLeadStatusActionSchema = z.object({
  type: z.literal("set_lead_status"),
  status: z.enum(["callback", "dnc", "converted", "failed"])
});

export const workflowActionSchema = z.discriminatedUnion("type", [
  scheduleCallbackActionSchema,
  markDncActionSchema,
  deliverWebhookActionSchema,
  setLeadStatusActionSchema
]);

export const workflowDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  scope: workflowScopeSchema,
  status: workflowStatusSchema,
  trigger: workflowTriggerSchema,
  actions: z.array(workflowActionSchema).min(1)
});

export type WorkflowDefinition = z.infer<typeof workflowDefinitionSchema>;
