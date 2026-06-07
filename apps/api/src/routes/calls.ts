import type { FastifyPluginAsync } from "fastify";
import {
  callRecordSchema,
  callTestConsoleRequestSchema,
  type WorkflowDefinition
} from "../../../../packages/domain/src/index.js";
import { buildRealtimeSessionBlueprint } from "../../../voice-gateway/src/openai-realtime-agent.js";
import { simulateDryRunCall } from "../../../workers/src/dry-run-call.js";
import type { SettingsStore } from "../store/settings-store.js";
import type { CallStore } from "../store/call-store.js";

type CallRouteOptions = {
  settingsStore: SettingsStore;
  callStore: CallStore;
};

function mapOutcomeToTriggerEvent(outcome: "interested" | "no_answer" | "dnc" | "callback_requested" | "error") {
  switch (outcome) {
    case "interested":
      return "call.interested";
    case "no_answer":
      return "call.no_answer";
    case "dnc":
      return "call.dnc";
    case "callback_requested":
      return "call.callback_requested";
    case "error":
    default:
      return "call.error";
  }
}

function applyWorkflowEffects(workflows: WorkflowDefinition[], outcome: "interested" | "no_answer" | "dnc" | "callback_requested" | "error") {
  const triggerEvent = mapOutcomeToTriggerEvent(outcome);
  const matching = workflows.filter((item) => item.status === "active" && item.trigger.event === triggerEvent);
  const now = new Date();

  let leadStatus: "callback" | "dnc" | "converted" | "failed" | undefined;
  let scheduledCallbackAt: string | undefined;

  for (const workflow of matching) {
    for (const action of workflow.actions) {
      if (action.type === "schedule_callback") {
        scheduledCallbackAt = new Date(now.getTime() + action.delayMinutes * 60_000).toISOString();
      }

      if (action.type === "mark_dnc") {
        leadStatus = "dnc";
      }

      if (action.type === "set_lead_status") {
        leadStatus = action.status;
      }
    }
  }

  return {
    workflowIds: matching.map((item) => item.id),
    leadStatus,
    scheduledCallbackAt
  };
}

export const callRoutes: FastifyPluginAsync<CallRouteOptions> = async (app, options) => {
  app.get("/", async () => ({
    items: await options.callStore.listCalls(),
    schemas: {
      callRecord: callRecordSchema.toJSONSchema()
    }
  }));

  app.post("/test-console", async (request, reply) => {
    const payload = callTestConsoleRequestSchema.parse(request.body);
    const providerConfigs = await options.settingsStore.listProviderConfigs();
    const secretDescriptors = await options.settingsStore.listSecretDescriptors();
    const workflows = await options.settingsStore.listWorkflowDefinitions();
    const workflowEffects = applyWorkflowEffects(workflows, payload.desiredOutcome);
    const blueprint = buildRealtimeSessionBlueprint({
      projectId: payload.projectId,
      agentName: payload.agentName,
      instructions: payload.instructions,
      runtimeConfig: payload.runtimeConfig,
      providerConfigs,
      secretDescriptors,
      workflowIds: workflowEffects.workflowIds
    });

    const simulated = simulateDryRunCall({
      projectId: payload.projectId,
      leadId: payload.leadId,
      provider: "telnyx",
      agentName: payload.agentName,
      targetNumber: payload.targetNumber,
      fromNumber: blueprint.session.fromNumber,
      workflowIds: blueprint.session.workflowIds,
      desiredOutcome: payload.desiredOutcome,
      leadStatus: workflowEffects.leadStatus,
      scheduledCallbackAt: workflowEffects.scheduledCallbackAt
    });

    const created = await options.callStore.createCall(simulated);
    return reply.code(201).send(created);
  });
};
