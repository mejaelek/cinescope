// @ts-check
import { test, expect } from "@playwright/test";

test("has title", async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/");

  // Expect a title "to contain" a substring.
  await expect(page).toHaveTitle(
    "CineScope | Discover Your Next favourite Film",
  );
});

test("Watchlist link", async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/");

  // Click the get started link.
  await page.getByRole("link", { name: "Watchlist" }).first().click();

  // Expects page to have a heading with the name of Installation.
  await expect(
    page.getByRole("heading", { name: "My Watchlist" }),
  ).toBeVisible();
});

test("Search link", async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/");

  // Click the get started link.
  await page.getByRole("link", { name: "Search" }).first().click();

  // Expects page to have a heading with the name of Installation.
  await expect(
    page.getByRole("heading", { name: "Search Films" }),
  ).toBeVisible();
});

test("Details button", async ({ page }) => {
  await page.goto("https://mejaelek.github.io/cinescope/");

  await page.getByRole("button", { name: "View Details" }).first().click();

  await expect(page.locator("#modal")).toBeVisible();
});
