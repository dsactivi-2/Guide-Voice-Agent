import { expect, test } from "@playwright/test";

test("settings page supports local provider and secret save flows", async ({ page, request }) => {
  await request.post("http://127.0.0.1:3001/settings/reset");
  await page.goto("/settings");
  await expect(page.getByText("Connected to the API control plane.")).toBeVisible();

  await page.getByLabel("Connection ID").fill("conn_demo_1");
  await page.getByLabel("Outbound Voice Profile").fill("ovp_demo_1");
  await page.getByLabel("Default Caller Number").fill("+491234567890");
  await page.getByRole("button", { name: "Save Provider" }).click();

  await expect(page.getByText("Saved provider conn_demo_1 via API.")).toBeVisible();
  await expect(page.getByText("conn_demo_1", { exact: true })).toBeVisible();

  await page.getByLabel("Secret", { exact: true }).selectOption("OPENAI_API_KEY");
  await page.getByLabel("Secret Value").fill("sk-demo-value");
  await page.getByRole("button", { name: "Save Secret" }).click();

  await expect(page.getByText("Saved secret OPENAI_API_KEY via API.")).toBeVisible();
  await expect(page.getByText("valid", { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText("Connected to the API control plane.")).toBeVisible();
  await expect(page.getByText("conn_demo_1", { exact: true })).toBeVisible();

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

  await page.goto("/agent-studio");

  await page.getByLabel("Agent Name").fill("Closer Demo");
  await page.getByRole("button", { name: "Build Session Blueprint" }).click();

  await expect(page.getByText("Session blueprint ready")).toBeVisible();
  await expect(page.getByText("conn_demo_blueprint", { exact: true })).toBeVisible();
  await expect(page.getByText("wf_demo", { exact: true })).toBeVisible();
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

  await page.goto("/agent-studio");
  await page.getByRole("button", { name: "Run Dry-Run Call" }).click();

  await expect(page.getByText("Dry-run call stored with outcome interested.")).toBeVisible();
  await expect(page.getByText("call_session.created, call_session.completed")).toBeVisible();

  await page.goto("/calls");
  await expect(page.getByRole("heading", { name: "Calls", exact: true })).toBeVisible();
  await expect(page.getByText("+491701234567", { exact: true })).toBeVisible();
  await expect(page.getByText("interested", { exact: true })).toBeVisible();
});
