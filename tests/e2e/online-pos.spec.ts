import { expect, test } from "@playwright/test";

// Existing POS behaviour that offline support must not change. These tests
// talk to `next start` directly, with the service worker active.
test.use({ baseURL: "http://localhost:3210" });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
});

test("Quick Pay completes a sale and starts the next order", async ({ page }) => {
  await page.goto("/quick-sales");
  await expect(page.getByText("Order # 8")).toBeVisible();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect(page.getByText("Order # 9")).toBeVisible();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
});

test("a cash payment shows the change due", async ({ page }) => {
  await page.goto("/quick-sales");
  await page.getByText("Fried rice").first().click();
  await page.getByRole("button", { name: "Payment" }).click();
  await page.keyboard.type("10000");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Change Due")).toBeVisible();
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText("Payment Successful!")).toBeVisible();
  await expect(page.getByText("2500.00").first()).toBeVisible();
});

test("a table order can be placed from Rooms", async ({ page }) => {
  await page.goto("/sales-room");
  await page.getByText("T 2", { exact: true }).click();
  await page.waitForURL("**/quick-sales?mode=dine-in&table=T%202");
  await page.getByRole("button", { name: "Order", exact: true }).click();
  await expect(page.getByText("Order Placed Successfully!")).toBeVisible();
  await page.getByRole("button", { name: /Return to Rooms/ }).click();
  await page.waitForURL("**/sales-room");
});

test("a kitchen ticket can be completed", async ({ page }) => {
  await page.goto("/kitchen");
  await page.getByRole("button", { name: /done|ready|complete/i }).last().click();
  await expect(page.getByText(/marked Ready & Plated!/)).toBeVisible();
});
