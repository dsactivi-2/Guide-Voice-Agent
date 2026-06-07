import { z } from "zod";

export const webhookEndpointStatusSchema = z.enum(["active", "disabled", "failing"]);
export const webhookEventTypeSchema = z.enum([
  "call.completed",
  "call.dnc",
  "call.callback_scheduled",
  "call.error",
  "campaign.started",
  "campaign.paused"
]);

export const webhookAuthSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("none")
  }),
  z.object({
    type: z.literal("bearer")
  }),
  z.object({
    type: z.literal("header"),
    headerName: z.string().min(1)
  })
]);

export const webhookEndpointSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.url(),
  status: webhookEndpointStatusSchema,
  eventTypes: z.array(webhookEventTypeSchema).min(1),
  auth: webhookAuthSchema
});

export type WebhookEndpoint = z.infer<typeof webhookEndpointSchema>;
