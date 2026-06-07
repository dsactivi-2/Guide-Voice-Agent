import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { envSchema } from "../../packages/config/src/env";

describe("environment schema", () => {
  it("requires core runtime variables", () => {
    const result = envSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe("operational docs", () => {
  it("includes the required phase 0 runbooks and ADR", () => {
    expect(existsSync("docs/runbooks/local-development.md")).toBe(true);
    expect(existsSync("docs/runbooks/staging-deploy.md")).toBe(true);
    expect(existsSync("docs/adrs/0001-monorepo-and-runtime.md")).toBe(true);
  });

  it("includes the phase 1 operator runbooks", () => {
    expect(existsSync("docs/runbooks/telnyx-operations.md")).toBe(true);
    expect(existsSync("docs/runbooks/secret-rotation.md")).toBe(true);
  });
});
