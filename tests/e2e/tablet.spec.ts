import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { connectTerminal, cutOff, hardToRead, openManager, openPos, signInAtHome, test } from "./pos";

// Selling on tablets, held either way.
test.use({ baseURL: "http://localhost:3210" });

const TABLETS = [
  { name: "small tablet, portrait", width: 600, height: 960 },
  { name: "iPad, portrait", width: 768, height: 1024 },
  { name: "iPad, landscape", width: 1024, height: 768 },
];
const SCREENS = [
  "/",
  "/quick-sales",
  "/sales-room",
  "/order-summary",
  "/kitchen",
  "/dashboard",
  "/transactions",
  "/sales-report",
  "/x-report",
  "/z-report",
  "/terminal",
  "/manager",
  "/activate",
];

for (const { name, width, height } of TABLETS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("every screen fits", async ({ page, server }) => {
      await page.goto("/");
      await expect(page.getByRole("link", { name: "Connect terminal" })).toBeInViewport({ ratio: 1 });
      // A long name must not push anything off the screen.
      await connectTerminal(page, server, "Front counter beside the main entrance");
      await page.goto(server.url);
      await signInAtHome(page);
      for (const path of SCREENS) {
        await page.goto(server.url + path);
        await expect(page.locator(".desktop-only-notice")).toBeHidden();
        await expect(page.locator(".desktop-app")).toBeVisible();
        await expect(page.locator(".desktop-app :is(button, a)").first()).toBeVisible();
        if (path !== "/activate") await expect(page.getByTestId("terminal-name").first()).toBeInViewport({ ratio: 1 });
        expect(await cutOff(page), path).toEqual([]);
      }
    });

    test("a cash sale can be made by touch", async ({ page, server }) => {
      await openPos(page, server);
      expect(await cutOff(page)).toEqual([]);
      await page.getByRole("button", { name: "Drinks" }).tap();
      await page.getByText("Strawberry Juice").first().tap();
      const pay = page.getByRole("button", { name: "Payment" });
      await expect(pay).toBeInViewport({ ratio: 1 });
      await pay.tap();
      await page.getByRole("button", { name: "Other Payment" }).tap();
      await expect(page.getByRole("button", { name: "Confirm Payment" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: "Not received yet" })).toBeInViewport({ ratio: 1 });
      expect(await cutOff(page), "other payment").toEqual([]);
      await page.getByRole("button", { name: "Cash", exact: true }).tap();
      const ok = page.getByRole("button", { name: "OK", exact: true });
      await expect(ok).toBeInViewport({ ratio: 1 });
      await ok.tap();
      await page.getByRole("button", { name: "Confirm Payment" }).tap();
      await expect(page.getByText("Payment Successful!")).toBeVisible();

      await page.goto(`${server.url}/kitchen`);
      await expect(page.getByRole("button", { name: "Start" }).first()).toBeVisible();
      expect(await cutOff(page), "kitchen").toEqual([]);
      await page.goto(`${server.url}/dashboard`);
      await expect(page.getByText("Recent Invoices")).toBeVisible();
      expect(await cutOff(page), "dashboard").toEqual([]);
      await page.goto(`${server.url}/transactions`);
      await page.getByRole("button", { name: /^Open order/ }).first().tap();
      await expect(page.getByRole("button", { name: "Print receipt" })).toBeInViewport({ ratio: 1 });
      expect(await cutOff(page), "transactions").toEqual([]);
      await page.goto(`${server.url}/sales-report`);
      await expect(page.getByRole("region", { name: "Items sold" })).toBeVisible();
      await page.getByRole("button", { name: "Dates", exact: true }).tap();
      expect(await cutOff(page), "sales report").toEqual([]);
      await page.goto(`${server.url}/x-report`);
      await page.getByRole("button", { name: "Count and close my drawer" }).tap();
      await expect(page.getByLabel("Cash in the drawer now")).toBeInViewport({ ratio: 1 });
      expect(await cutOff(page), "x report").toEqual([]);
    });

    test("the menu can be managed by touch", async ({ page, server }) => {
      await openPos(page, server);
      await openManager(page, server, "categories");
      await expect(page.getByRole("listitem", { name: "Drinks", exact: true })).toBeVisible();
      expect(await cutOff(page), "categories").toEqual([]);
      await page.getByRole("button", { name: "Menu items", exact: true }).tap();
      await expect(page.getByRole("listitem", { name: "Fried rice", exact: true })).toBeVisible();
      expect(await cutOff(page), "menu items").toEqual([]);
      await page.getByRole("button", { name: "Add item" }).tap();
      const save = page.getByRole("button", { name: "Save item" });
      await save.scrollIntoViewIfNeeded();
      await expect(save).toBeInViewport({ ratio: 1 });
      expect(await cutOff(page), "form").toEqual([]);
    });

    test("cashiers and terminals can be managed by touch", async ({ page, server }) => {
      await openPos(page, server);
      await openManager(page, server, "tables");
      await expect(page.getByLabel("New table")).toBeVisible();
      expect(await cutOff(page), "tables").toEqual([]);
      await openManager(page, server, "cashiers");
      await page.getByRole("button", { name: "Edit Cashier", exact: true }).tap();
      await expect(page.getByRole("button", { name: "Save cashier" })).toBeInViewport({ ratio: 1 });
      expect(await cutOff(page), "cashiers").toEqual([]);
      await page.getByRole("button", { name: "Managers", exact: true }).tap();
      await page.getByLabel("New manager's name").fill("Tablet");
      await page.getByLabel("New manager's email").fill(`${randomUUID()}@halalbite.test`);
      await page.getByRole("button", { name: "Add manager" }).tap();
      await expect(page.getByTestId("connection-code")).toBeVisible();
      expect(await cutOff(page), "managers").toEqual([]);
      await page.getByRole("button", { name: "My PIN", exact: true }).tap();
      await expect(page.getByRole("button", { name: "Save PIN" })).toBeVisible();
      expect(await cutOff(page), "my pin").toEqual([]);
      await page.getByRole("button", { name: "Terminals", exact: true }).tap();
      await page.getByLabel("New terminal").fill("Tablet bar");
      await page.getByRole("button", { name: "Add terminal" }).tap();
      await expect(page.getByTestId("connection-code")).toBeInViewport({ ratio: 1 });
      await page.getByRole("button", { name: /^Delete / }).last().tap();
      expect(await cutOff(page), "terminals").toEqual([]);
      await page.goto(`${server.url}/terminal`);
      await page.getByRole("button", { name: "Change", exact: true }).tap();
      await page.getByRole("button", { name: "Save changes" }).scrollIntoViewIfNeeded();
      await expect(page.getByRole("button", { name: "Save changes" })).toBeInViewport({ ratio: 1 });
      expect(await cutOff(page), "own details").toEqual([]);
    });
  });
}

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("asks for a larger screen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Larger screen required")).toBeVisible();
    await expect(page.locator(".desktop-app")).toBeHidden();
    for (const [width, height] of [[320, 568], [390, 844], [599, 800]]) {
      await page.setViewportSize({ width, height });
      await expect(page.getByRole("link", { name: "Open the Manager page" })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await hardToRead(page), `${width}`).toEqual([]);
    }
    await page.getByRole("link", { name: "Open the Manager page" }).click();
    await expect(page.getByText("Larger screen required")).toBeHidden();
    await expect(page.getByLabel("Manager email")).toBeVisible();
  });

  test("lets a new manager choose a password", async ({ page }) => {
    await page.goto("/activate");
    await expect(page.getByText("Larger screen required")).toBeHidden();
    await expect(page.getByRole("button", { name: "Create my account" })).toBeInViewport({ ratio: 1 });
    expect(await cutOff(page)).toEqual([]);
    // The rest of the POS still asks for a larger screen.
    await page.getByTitle("Return to Dashboard Hub").click();
    await expect(page.getByText("Larger screen required")).toBeVisible();
  });
});
