import type { FastifyPluginAsync } from "fastify";
import {
  callRecordSchema,
  callTestConsoleRequestSchema
} from "../../../../packages/domain/src/index.js";
import { buildRealtimeSessionBlueprint } from "../../../voice-gateway/src/openai-realtime-agent.js";
import { simulateDryRunCall } from "../../../workers/src/dry-run-call.js";
import type { SettingsStore } from "../store/settings-store.js";
import type { CallStore } from "../store/call-store.js";

type CallRouteOptions = {
  settingsStore: SettingsStore;
  callStore: CallStore;
};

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
    const blueprint = buildRealtimeSessionBlueprint({
      projectId: payload.projectId,
      agentName: payload.agentName,
      instructions: payload.instructions,
      runtimeConfig: payload.runtimeConfig,
      providerConfigs,
      secretDescriptors,
      workflowIds: workflows.filter((item) => item.status === "active").map((item) => item.id)
    });

    const simulated = simulateDryRunCall({
      projectId: payload.projectId,
      leadId: payload.leadId,
      provider: "telnyx",
      agentName: payload.agentName,
      targetNumber: payload.targetNumber,
      fromNumber: blueprint.session.fromNumber,
      workflowIds: blueprint.session.workflowIds,
      desiredOutcome: payload.desiredOutcome
    });

    const created = await options.callStore.createCall(simulated);
    return reply.code(201).send(created);
  });
};
