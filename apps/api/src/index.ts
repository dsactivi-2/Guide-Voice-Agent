import cors from "@fastify/cors";
import Fastify from "fastify";
import { healthRoutes } from "./routes/health.js";
import { campaignRoutes } from "./routes/campaigns.js";
import { projectRoutes } from "./routes/projects.js";
import { settingsRoutes } from "./routes/settings.js";
import {
  getDefaultSettingsStore,
  type SettingsStore
} from "./store/settings-store.js";

type BuildServerOptions = {
  settingsStore?: SettingsStore;
};

export function buildServer(options: BuildServerOptions = {}) {
  const app = Fastify({ logger: false });
  const settingsStore = options.settingsStore ?? getDefaultSettingsStore();
  void app.register(cors, { origin: true });
  void app.register(healthRoutes, { prefix: "/health" });
  void app.register(projectRoutes, { prefix: "/projects" });
  void app.register(campaignRoutes, { prefix: "/campaigns" });
  void app.register(settingsRoutes, {
    prefix: "/settings",
    settingsStore
  });
  return app;
}
