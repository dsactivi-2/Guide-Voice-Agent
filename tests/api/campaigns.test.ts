import { describe, expect, it } from "vitest";
import { campaignSchema } from "../../packages/domain/src/campaigns";
import { projectSchema } from "../../packages/domain/src/projects";

describe("shared core domain schemas", () => {
  it("supports project and campaign creation payloads", () => {
    expect(projectSchema.parse({ name: "Project Alpha", defaultMarket: "DE" }).name).toBe("Project Alpha");
    expect(campaignSchema.parse({ name: "Close DE Q1", flowType: "b2b_closing" }).flowType).toBe("b2b_closing");
  });
});
