import cors from "@fastify/cors";
import Fastify from "fastify";
import { healthRoutes } from "./routes/health.js";
import { campaignRoutes } from "./routes/campaigns.js";
import { projectRoutes } from "./routes/projects.js";
import { settingsRoutes } from "./routes/settings.js";

export function buildServer() {
  const app = Fastify({ logger: false });
  void app.register(cors, { origin: true });
  void app.register(healthRoutes, { prefix: "/health" });
  void app.register(projectRoutes, { prefix: "/projects" });
  void app.register(campaignRoutes, { prefix: "/campaigns" });
  void app.register(settingsRoutes, { prefix: "/settings" });
  return app;
}

const shouldStart = process.argv[1] && import.meta.url.endsWith(process.argv[1]);

if (shouldStart) {
  const port = Number(process.env.PORT_API ?? "3001");
  const app = buildServer();
  app
    .listen({ host: "0.0.0.0", port })
    .catch((error) => {
      app.log.error(error);
      process.exit(1);
    });
}
