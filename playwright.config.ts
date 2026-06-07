import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/web",
  use: {
    baseURL: "http://127.0.0.1:3000"
  },
  webServer: [
    {
      command: "pnpm --filter @voicesales/api dev",
      port: 3001,
      reuseExistingServer: true,
      timeout: 120000
    },
    {
      command: "pnpm --filter @voicesales/web dev",
      port: 3000,
      reuseExistingServer: true,
      timeout: 120000
    }
  ]
});
