// @ts-check
import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/");

  // Click first add to Watchlist.
  await page
    .getByRole("button", { name: "+ Add to Watchlist" })
    .first()
    .click();
});

test("Watchlist Button", async ({ page }) => {
  await expect(page.getByRole("button", { name: "♥ Saved" })).toBeVisible();
});

test("Watchlist count", async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/watchlist");

  await expect(page.locator("#stat-total")).toHaveText("1");
});

test("Remove from Watchlist", async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/watchlist");

  await page.getByRole("button", { name: "Remove from Watchlist" }).click();

  await expect(page.locator("#stat-total")).toHaveText("0");
});
