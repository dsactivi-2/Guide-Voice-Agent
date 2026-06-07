import cors from "@fastify/cors";
import Fastify from "fastify";
import { healthRoutes } from "./routes/health.js";
import { campaignRoutes } from "./routes/campaigns.js";
import { callRoutes } from "./routes/calls.js";
import { projectRoutes } from "./routes/projects.js";
import { settingsRoutes } from "./routes/settings.js";
import {
  createMemoryCallStore,
  type CallStore
} from "./store/call-store.js";
import {
  getDefaultSettingsStore,
  type SettingsStore
} from "./store/settings-store.js";

type BuildServerOptions = {
  settingsStore?: SettingsStore;
  callStore?: CallStore;
};

export function buildServer(options: BuildServerOptions = {}) {
  const app = Fastify({ logger: false });
  const settingsStore = options.settingsStore ?? getDefaultSettingsStore();
  const callStore = options.callStore ?? createMemoryCallStore();
  void app.register(cors, { origin: true });
  void app.register(healthRoutes, { prefix: "/health" });
  void app.register(projectRoutes, { prefix: "/projects" });
  void app.register(campaignRoutes, { prefix: "/campaigns" });
  void app.register(callRoutes, {
    prefix: "/calls",
    settingsStore,
    callStore
  });
  void app.register(settingsRoutes, {
    prefix: "/settings",
    settingsStore,
    callStore
  });
  return app;
}
