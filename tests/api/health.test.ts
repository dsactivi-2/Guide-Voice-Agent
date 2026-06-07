import { describe, expect, it } from "vitest";

describe("workspace bootstrap", () => {
  it("exposes a root package name", async () => {
    const pkg = await import("../../package.json");
    expect(pkg.name).toBe("voice-sales-os");
  });
});

describe("api skeleton", () => {
  it("exports a buildServer factory", async () => {
    const mod = await import("../../apps/api/src/index");
    expect(typeof mod.buildServer).toBe("function");
  });
});
