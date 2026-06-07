import Fastify from "fastify";

export function buildVoiceGateway() {
  const app = Fastify({ logger: false });
  app.get("/health", async () => ({
    status: "ok",
    service: "voice-gateway"
  }));
  return app;
}

const shouldStart = process.argv[1] && import.meta.url.endsWith(process.argv[1]);

if (shouldStart) {
  const port = Number(process.env.PORT_VOICE_GATEWAY ?? "3002");
  const app = buildVoiceGateway();
  app.listen({ host: "0.0.0.0", port }).catch(() => process.exit(1));
}
