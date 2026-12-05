import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/search");

  // Click first add to Watchlist.
  await page.getByPlaceholder("Enter a film title…").fill("a working man");
});

test("Search result", async ({ page }) => {
  await expect(
    page.getByRole("img", { name: "Poster for A Working Man" }),
  ).toBeVisible();
});

test("Recent Search Button", async ({ page }) => {
  await expect(page.locator("[data-term='a working man']")).toBeVisible();
});
