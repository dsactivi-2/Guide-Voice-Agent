import Fastify from "fastify";
import { getProviderHealthSnapshot } from "./config.js";
import { normalizeTelnyxEvent } from "./normalize-telnyx-event.js";
import { buildRealtimeSessionBlueprint } from "./openai-realtime-agent.js";

export function buildVoiceGateway() {
  const app = Fastify({ logger: false });
  app.get("/health", async () => ({
    status: "ok",
    service: "voice-gateway"
  }));
  app.get("/provider-health", async () => getProviderHealthSnapshot());
  app.post("/events/telnyx/normalize", async (request, reply) => {
    try {
      return normalizeTelnyxEvent(request.body);
    } catch (error) {
      return reply.code(400).send({
        error: "invalid_telnyx_event",
        message: error instanceof Error ? error.message : "unknown_error"
      });
    }
  });
  app.post("/sessions/blueprint", async (request, reply) => {
    try {
      return buildRealtimeSessionBlueprint(request.body as never);
    } catch (error) {
      return reply.code(400).send({
        error: "invalid_session_blueprint",
        message: error instanceof Error ? error.message : "unknown_error"
      });
    }
  });
  return app;
}

const shouldStart = process.argv[1] && import.meta.url.endsWith(process.argv[1]);

if (shouldStart) {
  const port = Number(process.env.PORT_VOICE_GATEWAY ?? "3002");
  const app = buildVoiceGateway();
  app.listen({ host: "0.0.0.0", port }).catch(() => process.exit(1));
}
