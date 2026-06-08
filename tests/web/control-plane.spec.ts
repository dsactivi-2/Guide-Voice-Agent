import { expect, test } from "@playwright/test";

test("settings page supports local provider and secret save flows", async ({ page, request }) => {
  await request.post("http://127.0.0.1:3001/settings/reset");
  await page.goto("/settings");
  await expect(page.getByText("Connected to the API control plane.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Discover from Telnyx" })).toBeVisible();

  await page.getByLabel("Connection ID").fill("conn_demo_1");
  await page.getByLabel("Outbound Voice Profile").fill("ovp_demo_1");
  await page.getByLabel("Default Caller Number").fill("+491234567890");
  await page.getByRole("button", { name: "Save Provider" }).click();

  await expect(page.getByText("Saved provider conn_demo_1 via API.")).toBeVisible();
  const providersCard = page.locator("#providers");
  await expect(providersCard.getByText("conn_demo_1", { exact: true })).toBeVisible();
  await expect(page.getByText("runtime ready")).toBeVisible();

  await page.getByLabel("Secret", { exact: true }).selectOption("OPENAI_API_KEY");
  await page.getByLabel("Secret Value").fill("sk-demo-value");
  await page.getByRole("button", { name: "Save Secret" }).click();

  await expect(page.getByText("Saved secret OPENAI_API_KEY via API.")).toBeVisible();
  const secretsCard = page.locator(".card").filter({
    has: page.getByRole("heading", { name: "API Keys & Secrets" })
  });
  const openAiSecretItem = secretsCard.locator(".stack-item").filter({
    has: page.locator("strong", { hasText: "OPENAI_API_KEY" })
  });
  await expect(openAiSecretItem).toContainText("valid");
  await expect(openAiSecretItem).toContainText(/env|stored_value/);
  await expect(openAiSecretItem).toContainText(
    /OPENAI_API_KEY (is configured in the process environment|resolved from the control-plane store)\./
  );

  await page.getByLabel("Secret", { exact: true }).selectOption("OPENAI_WEBHOOK_SECRET");
  await page.getByLabel("Secret Value").fill("whsec-demo-value");
  await page.getByRole("button", { name: "Save Secret" }).click();
  await expect(page.getByText("Saved secret OPENAI_WEBHOOK_SECRET via API.")).toBeVisible();
  await page.getByLabel("Default Project ID").fill("project_ui_runtime");
  await page.getByLabel("OpenAI Project ID").fill("proj_ui_runtime");
  await page.getByLabel("API Public Base URL").fill("https://api.ui.example.com");
  await page.getByLabel("Voice Gateway Public Base URL").fill("https://gateway.ui.example.com");
  await page.getByLabel("Test Target Number 1").fill("+491700000111");
  await page.getByLabel("Realtime Model").fill("gpt-4o-realtime-preview");
  await page.getByLabel("Realtime Voice").fill("marin");
  await page.getByLabel("Realtime Language").fill("de");
  await page.getByLabel("Default Agent Name").fill("UI Runtime Closer");
  await page.getByLabel("Default Agent Instructions").fill("Use the UI runtime instructions.");
  await page.getByLabel("Initial Sideband Response").fill("Use the UI runtime greeting.");
  await page.getByRole("button", { name: "Save Runtime Settings" }).click();
  await expect(page.getByText("Saved runtime settings via API.")).toBeVisible();
  const routingManifestCard = page.locator(".card").filter({
    has: page.getByRole("heading", { name: "Public Routing Manifest" })
  });
  await expect(
    routingManifestCard.getByText("sip:proj_ui_runtime@sip.api.openai.com;transport=tls")
  ).toBeVisible();
  await expect(
    routingManifestCard.getByText("https://gateway.ui.example.com/webhooks/openai/realtime")
  ).toBeVisible();
  await expect(
    routingManifestCard.getByText("https://api.ui.example.com/calls/events/telnyx")
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Live Runtime Requirements" })).toBeVisible();
  const webhookRuntimeItem = page.locator(".stack-item").filter({
    has: page.locator("strong", { hasText: "OPENAI_WEBHOOK_SECRET" })
  });
  await expect(webhookRuntimeItem.first()).toBeVisible();
  await page.getByRole("button", { name: "Run Live Runtime Audit" }).click();
  await expect(page.getByText(/Live runtime audit finished with/)).toBeVisible({
    timeout: 15000
  });
  const runtimeRequirementsCard = page.locator(".card").filter({
    has: page.getByRole("heading", { name: "Live Runtime Requirements" })
  });
  await expect(
    runtimeRequirementsCard
      .getByText("OPENAI_WEBHOOK_SECRET resolved from the control-plane store.")
      .first()
  ).toBeVisible();
  await expect(runtimeRequirementsCard.getByText("gpt-4o-realtime-preview / marin / de")).toBeVisible();
  await expect(runtimeRequirementsCard.getByText("UI Runtime Closer")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Public Reachability Audit" })).toBeVisible();
  await page.getByRole("button", { name: "Run Public Reachability Audit" }).click();
  await expect(page.getByText(/Public reachability audit finished with/)).toBeVisible();
  await expect(page.getByText("routing.openai-webhook-reachability")).toBeVisible();
  await page.getByLabel("Runtime Profile Name").fill("does-not-exist");
  await page.getByRole("button", { name: "Run Runtime Profile Lint" }).click();
  await expect(page.getByText("Runtime profile lint finished with FAIL for does-not-exist.")).toBeVisible();
  await expect(page.getByText("profile.file.profile-env")).toBeVisible();
  const profileEnvItem = page.locator(".stack-item").filter({
    has: page.locator("strong", { hasText: "Profile Env" })
  });
  await expect(profileEnvItem.getByText(/\.env\.1password\.does-not-exist$/)).toBeVisible();

  await page.reload();
  await expect(page.getByText("Connected to the API control plane.")).toBeVisible();
  await expect(providersCard.getByText("conn_demo_1", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Reset Control Plane Data" }).click();
  await expect(page.getByText("Reset control plane data via API.")).toBeVisible();
  await expect(page.getByText("No provider saved yet.")).toBeVisible();
  await expect(page.getByText("No workflow saved yet.")).toBeVisible();
});

test("agent studio can build a local session blueprint", async ({ page, request }) => {
  await request.post("http://127.0.0.1:3001/settings/reset");
  await page.goto("/settings");

  await page.getByLabel("Connection ID").fill("conn_demo_blueprint");
  await page.getByLabel("Outbound Voice Profile").fill("ovp_demo_blueprint");
  await page.getByLabel("Default Caller Number").fill("+491111111111");
  await page.getByRole("button", { name: "Save Provider" }).click();

  await page.getByLabel("Secret", { exact: true }).selectOption("OPENAI_API_KEY");
  await page.getByLabel("Secret Value").fill("sk-demo-value");
  await page.getByRole("button", { name: "Save Secret" }).click();

  await page.getByLabel("Secret", { exact: true }).selectOption("TELNYX_API_KEY");
  await page.getByLabel("Secret Value").fill("tx-demo-value");
  await page.getByRole("button", { name: "Save Secret" }).click();

  await page.getByLabel("Workflow ID").fill("wf_demo");
  await page.getByLabel("Workflow Name").fill("Retry Demo");
  await page.getByRole("button", { name: "Save Workflow" }).click();

  await page.getByLabel("Default Project ID").fill("project_agent_blueprint");
  await page.getByLabel("OpenAI Project ID").fill("proj_agent_blueprint");
  await page.getByLabel("API Public Base URL").fill("https://api.agent-blueprint.example.com");
  await page.getByLabel("Voice Gateway Public Base URL").fill("https://gateway.agent-blueprint.example.com");
  await page.getByLabel("Realtime Model").fill("gpt-4o-realtime-preview");
  await page.getByLabel("Realtime Voice").fill("marin");
  await page.getByLabel("Realtime Language").fill("de");
  await page.getByLabel("Default Agent Name").fill("Blueprint Runtime Closer");
  await page.getByLabel("Default Agent Instructions").fill("Use blueprint runtime instructions.");
  await page.getByLabel("Initial Sideband Response").fill("Use blueprint runtime greeting.");
  await page.getByRole("button", { name: "Save Runtime Settings" }).click();
  await expect(page.getByText("Saved runtime settings via API.")).toBeVisible();
  const runtimeSettingsResponse = await request.get("http://127.0.0.1:3001/settings/runtime-settings");
  await expect(runtimeSettingsResponse.ok()).toBeTruthy();
  await expect((await runtimeSettingsResponse.json()).item.defaultProjectId).toBe(
    "project_agent_blueprint"
  );

  await page.goto("/agent-studio");
  await expect(
    page.getByText("Loaded provider and workflow data from the API control plane.")
  ).toBeVisible({ timeout: 15000 });

  await expect(page.getByLabel("Project ID")).toHaveValue("project_agent_blueprint");
  await expect(page.getByLabel("Agent Name")).toHaveValue("Blueprint Runtime Closer");
  await expect(page.getByLabel("Model")).toHaveValue("gpt-4o-realtime-preview");
  await expect(page.getByLabel("Voice")).toHaveValue("marin");
  await page.getByLabel("Agent Name").fill("Closer Demo");
  await page.getByRole("button", { name: "Build Session Blueprint" }).click();

  await expect(page.getByText("Session blueprint ready")).toBeVisible();
  await expect(page.getByText("conn_demo_blueprint").first()).toBeVisible();
  await expect(page.getByText("wf_demo", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Live Runtime Readiness" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "OpenAI Runtime Validation" })).toBeVisible();
  await expect(page.getByText("all runtime fields present")).toBeVisible();
  await expect(page.getByText("gpt-4o-realtime-preview / marin / de")).toBeVisible();
  await expect(page.getByText("Blueprint Runtime Closer")).toBeVisible();

  await page.getByRole("button", { name: "Run Live Runtime Audit" }).click();
  await expect(page.getByText("Live runtime audit finished with FAIL.")).toBeVisible();
  await expect(page.getByText("openai.webhook-secret")).toBeVisible();
  await expect(page.getByText("OPENAI_WEBHOOK_SECRET is missing from env and the control-plane store.")).toBeVisible();

  await page.getByRole("button", { name: "Start Live Call" }).click();
  await expect(page.getByRole("status")).toContainText("request_failed:412");
});

test("agent studio test console persists a dry-run call that appears in calls", async ({ page, request }) => {
  await request.post("http://127.0.0.1:3001/settings/reset");
  await page.goto("/settings");

  await page.getByLabel("Connection ID").fill("conn_demo_runtime");
  await page.getByLabel("Outbound Voice Profile").fill("ovp_demo_runtime");
  await page.getByRole("button", { name: "Save Provider" }).click();

  await page.getByLabel("Secret", { exact: true }).selectOption("OPENAI_API_KEY");
  await page.getByLabel("Secret Value").fill("sk-demo-runtime");
  await page.getByRole("button", { name: "Save Secret" }).click();

  await page.getByLabel("Secret", { exact: true }).selectOption("TELNYX_API_KEY");
  await page.getByLabel("Secret Value").fill("telnyx-demo-runtime");
  await page.getByRole("button", { name: "Save Secret" }).click();

  await page.getByLabel("Workflow ID").fill("wf_demo_runtime");
  await page.getByLabel("Workflow Name").fill("Runtime Workflow");
  await page.getByRole("button", { name: "Save Workflow" }).click();

  await page.getByLabel("Default Project ID").fill("project_agent_runtime");
  await page.getByLabel("OpenAI Project ID").fill("proj_agent_runtime");
  await page.getByLabel("API Public Base URL").fill("https://api.agent-runtime.example.com");
  await page.getByLabel("Voice Gateway Public Base URL").fill("https://gateway.agent-runtime.example.com");
  await page.getByRole("button", { name: "Save Runtime Settings" }).click();
  await expect(page.getByText("Saved runtime settings via API.")).toBeVisible();
  const runtimeSettingsResponse = await request.get("http://127.0.0.1:3001/settings/runtime-settings");
  await expect(runtimeSettingsResponse.ok()).toBeTruthy();
  await expect((await runtimeSettingsResponse.json()).item.defaultProjectId).toBe(
    "project_agent_runtime"
  );

  await page.goto("/agent-studio");
  await expect(
    page.getByText("Loaded provider and workflow data from the API control plane.")
  ).toBeVisible({ timeout: 15000 });
  await expect(page.getByLabel("Project ID")).toHaveValue("project_agent_runtime");
  await page.getByLabel("Target Number").fill("+491701234567");
  await page.getByRole("button", { name: "Run Dry-Run Call" }).click();

  await expect(page.getByText("Dry-run call stored with outcome interested.")).toBeVisible();
  await expect(page.getByText("call_session.created, call_session.completed")).toBeVisible();

  await page.goto("/calls");
  await expect(page.getByRole("heading", { name: "Calls", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sessions" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Attempts" })).toBeVisible();
  await expect(page.getByText("+491701234567", { exact: true })).toBeVisible();
  await expect(page.getByText("interested", { exact: true })).toBeVisible();
});
