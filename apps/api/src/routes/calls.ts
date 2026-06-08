import type { FastifyPluginAsync } from "fastify";
import {
  callRecordSchema,
  callTestConsoleRequestSchema,
  liveCallStartRequestSchema,
  type WorkflowDefinition
} from "../../../../packages/domain/src/index.js";
import { buildRealtimeSessionBlueprint } from "../../../voice-gateway/src/openai-realtime-agent.js";
import { normalizeTelnyxEvent } from "../../../voice-gateway/src/normalize-telnyx-event.js";
import { runLiveRuntimeAudit } from "../../../voice-gateway/src/live-runtime-audit.js";
import type { CallDispatch } from "../../../workers/src/runtime-queue.js";
import type { SettingsStore } from "../store/settings-store.js";
import {
  buildEffectiveRuntimeEnv,
  buildEffectiveSecretDescriptors,
  resolveEffectiveRuntimeState
} from "../runtime-env.js";
import type { RuntimeSecretResolver } from "../secret-resolver.js";
import { verifyTelnyxWebhookSignature } from "../telnyx-webhook.js";

type CallRouteOptions = {
  settingsStore: SettingsStore;
  callStore: import("../store/call-store.js").CallStore;
  callDispatch: CallDispatch;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  resolveSecretReference?: RuntimeSecretResolver;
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
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;

  function resolveApiWebhookBaseUrl(runtimeEnv: Record<string, string | undefined>) {
    const value = runtimeEnv.API_PUBLIC_BASE_URL?.trim();
    return value && value.length > 0 ? value : undefined;
  }

  app.get("/", async () => ({
    items: await options.callStore.listCalls(),
    schemas: {
      callRecord: callRecordSchema.toJSONSchema()
    }
  }));

  app.get("/sessions", async () => ({
    items: await options.callStore.listCallSessions()
  }));

  app.get("/attempts", async () => ({
    items: await options.callStore.listCallAttempts()
  }));

  app.post("/test-console", async (request, reply) => {
    const payload = callTestConsoleRequestSchema.parse(request.body);
    const providerConfigs = await options.settingsStore.listProviderConfigs();
    const storedSecretDescriptors = await options.settingsStore.listSecretDescriptors();
    const runtimeState = await resolveEffectiveRuntimeState(env, options.settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    const secretDescriptors = buildEffectiveSecretDescriptors(
      runtimeState.runtimeSecrets,
      storedSecretDescriptors
    );
    const workflows = await options.settingsStore.listWorkflowDefinitions();
    const workflowEffects = applyWorkflowEffects(workflows, payload.desiredOutcome);
    let blueprint: ReturnType<typeof buildRealtimeSessionBlueprint>;
    try {
      blueprint = buildRealtimeSessionBlueprint(
        {
          projectId: payload.projectId,
          agentName: payload.agentName,
          instructions: payload.instructions,
          runtimeConfig: payload.runtimeConfig,
          providerConfigs,
          secretDescriptors,
          workflowIds: workflowEffects.workflowIds
        },
        runtimeState.env
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown_error";
      const statusCode =
        message === "required_provider_secrets_missing" || message === "telnyx_provider_config_missing"
          ? 412
          : 400;
      return reply.code(statusCode).send({
        error: "test_console_not_ready",
        message
      });
    }

    const created = await options.callDispatch.dispatchDryRunCall({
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
    return reply.code(201).send(created);
  });

  app.post("/live-start", async (request, reply) => {
    const payload = liveCallStartRequestSchema.parse(request.body);
    const providerConfigs = await options.settingsStore.listProviderConfigs();
    const runtimeEnv = await buildEffectiveRuntimeEnv(env, options.settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    const audit = await runLiveRuntimeAudit(runtimeEnv, fetchImpl, providerConfigs);

    if (audit.overall === "FAIL") {
      return reply.code(412).send({
        error: "live_runtime_not_ready",
        audit
      });
    }

    const runtimeState = await resolveEffectiveRuntimeState(env, options.settingsStore, {
      resolveSecretReference: options.resolveSecretReference
    });
    const storedSecretDescriptors = await options.settingsStore.listSecretDescriptors();
    const secretDescriptors = buildEffectiveSecretDescriptors(
      runtimeState.runtimeSecrets,
      storedSecretDescriptors
    );
    const webhookUrl = resolveApiWebhookBaseUrl(runtimeEnv);
    const blueprint = buildRealtimeSessionBlueprint(
      {
        projectId: payload.projectId,
        agentName: payload.agentName,
        instructions: payload.instructions,
        runtimeConfig: payload.runtimeConfig,
        providerConfigs,
        secretDescriptors,
        workflowIds: []
      },
      runtimeEnv
    );

    const now = new Date().toISOString();
    const session = await options.callStore.createCallSession({
      projectId: payload.projectId,
      leadId: payload.leadId,
      provider: "telnyx",
      agentName: payload.agentName,
      targetNumber: payload.targetNumber,
      fromNumber: blueprint.session.fromNumber,
      status: "queued",
      workflowIds: blueprint.session.workflowIds,
      attemptCount: 1,
      latestAttemptAt: now,
      createdAt: now,
      updatedAt: now
    });

    const attempt = await options.callStore.createCallAttempt({
      callSessionRecordId: session.id,
      attemptNumber: 1,
      projectId: payload.projectId,
      leadId: payload.leadId,
      provider: "telnyx",
      agentName: payload.agentName,
      targetNumber: payload.targetNumber,
      fromNumber: blueprint.session.fromNumber,
      status: "queued",
      outcome: "unknown",
      workflowIds: blueprint.session.workflowIds,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
      events: []
    });

    const call = await options.callStore.createCall({
      callSessionRecordId: session.id,
      callAttemptRecordId: attempt.id,
      projectId: payload.projectId,
      leadId: payload.leadId,
      provider: "telnyx",
      agentName: payload.agentName,
      targetNumber: payload.targetNumber,
      fromNumber: blueprint.session.fromNumber,
      status: "queued",
      outcome: "unknown",
      workflowIds: blueprint.session.workflowIds,
      createdAt: now,
      updatedAt: now,
      events: []
    });

    const job = await options.callDispatch.dispatchLiveCallStart({
      sessionRecordId: session.id,
      attemptRecordId: attempt.id,
      callRecordId: call.id,
      projectId: payload.projectId,
      leadId: payload.leadId,
      provider: "telnyx",
      agentName: payload.agentName,
      instructions: payload.instructions,
      targetNumber: payload.targetNumber,
      fromNumber: blueprint.session.fromNumber,
      runtimeConfig: payload.runtimeConfig,
      connectionId: blueprint.session.connectionId,
      webhookUrl,
      workflowIds: blueprint.session.workflowIds
    });

    return reply.code(201).send({
      call,
      session,
      attempt,
      job,
      blueprint: {
        connectionId: blueprint.session.connectionId,
        outboundVoiceProfileId: blueprint.session.outboundVoiceProfileId,
        fromNumber: blueprint.session.fromNumber,
        webhookUrl: webhookUrl ? new URL("/calls/events/telnyx", webhookUrl).toString() : undefined
      }
    });
  });

  app.get("/events/telnyx", async () => ({
    status: "ready",
    method: "POST",
    service: "api"
  }));

  app.post("/events/telnyx", { config: { rawBody: true } }, async (request, reply) => {
    try {
      const rawBody =
        typeof request.rawBody === "string"
          ? request.rawBody
          : Buffer.isBuffer(request.rawBody)
            ? request.rawBody.toString("utf8")
            : JSON.stringify(request.body);
      const runtimeEnv = await buildEffectiveRuntimeEnv(env, options.settingsStore, {
        resolveSecretReference: options.resolveSecretReference
      });
      verifyTelnyxWebhookSignature(rawBody, request.headers, runtimeEnv);
      const normalized = normalizeTelnyxEvent(request.body);
      const job = await options.callDispatch.dispatchTelnyxRuntimeEvent({
        ...normalized,
        fallbackProjectId: runtimeEnv.VOICE_SALES_PROJECT_ID?.trim() || undefined,
        fallbackAgentName: "Live Runtime",
        fallbackWorkflowIds: []
      });
      return reply.code(202).send({
        normalized,
        job
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown_error";
      if (message.startsWith("telnyx_") || message === "invalid_telnyx_public_key_format") {
        const statusCode =
          message === "telnyx_public_key_missing" ? 503 : 403;
        return reply.code(statusCode).send({
          error:
            statusCode === 503
              ? "telnyx_webhook_verification_unavailable"
              : "invalid_telnyx_webhook_signature",
          message
        });
      }
      return reply.code(400).send({
        error: "invalid_telnyx_call_event",
        message
      });
    }
  });
};
