import { expect, test } from "@playwright/test";

test("operator shell exposes primary navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Campaigns" })).toBeVisible();
});
