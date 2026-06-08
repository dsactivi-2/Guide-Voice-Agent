import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/web",
  use: {
    baseURL: "http://127.0.0.1:3000"
  },
  webServer: [
    {
      command: "pnpm --filter @voicesales/api dev",
      env: {
        ...process.env,
        CALL_RUNTIME_DRIVER: "memory",
        SETTINGS_STORE_DRIVER: "memory"
      },
      port: 3001,
      reuseExistingServer: true,
      timeout: 120000
    },
    {
      command: "pnpm --filter @voicesales/voice-gateway dev",
      env: {
        ...process.env,
        CALL_RUNTIME_DRIVER: "memory",
        SETTINGS_STORE_DRIVER: "memory",
        OPENAI_API_KEY: "",
        TELNYX_API_KEY: "",
        TELNYX_CONNECTION_ID: "",
        TELNYX_OUTBOUND_VOICE_PROFILE_ID: "",
        TELNYX_DEFAULT_CALLER_NUMBER: ""
      },
      port: 3002,
      reuseExistingServer: true,
      timeout: 120000
    },
    {
      command: "pnpm --filter @voicesales/web dev",
      env: {
        ...process.env,
        CALL_RUNTIME_DRIVER: "memory",
        SETTINGS_STORE_DRIVER: "memory"
      },
      port: 3000,
      reuseExistingServer: true,
      timeout: 120000
    }
  ]
});
