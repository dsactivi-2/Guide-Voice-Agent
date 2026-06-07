import { expect, test } from "@playwright/test";

test("operator shell exposes primary navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Campaigns" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Calls" })).toBeVisible();
  await expect(page.getByRole("link", { name: "QA / Review" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reports" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Compliance" })).toBeVisible();
});

test("primary navigation links land on working operator pages", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", { name: "Calls" }).click();
  await expect(page.getByRole("heading", { name: "Calls", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "QA / Review" }).click();
  await expect(page.getByRole("heading", { name: "QA / Review", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Reports" }).click();
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Compliance" }).click();
  await expect(page.getByRole("heading", { name: "Compliance", exact: true })).toBeVisible();
});
