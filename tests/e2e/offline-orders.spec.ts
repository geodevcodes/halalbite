import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { chromium, expect, type Page } from "@playwright/test";
import { card, connectTerminal, openPos, readStored, signIn, test, unique, type Stored } from "./pos";

/** Every order must have its items and operations, and nothing may be loose. */
function expectWholeOrders({ orders, orderItems, payments, syncQueue }: Stored) {
  const ids = new Set(orders.map((o) => o.localId));
  expect(new Set(orders.map((o) => o.number)).size).toBe(orders.length);
  for (const order of orders) {
    const own = <T extends { orderId: string }>(rows: T[]) => rows.filter((r) => r.orderId === order.localId);
    expect(own(orderItems).length).toBeGreaterThan(0);
    expect(own(syncQueue).some((o) => o.type === "ORDER_SAVED")).toBe(true);
    if (order.status === "PAID") {
      expect(own(payments).filter((p) => p.status === "CONFIRMED")).toHaveLength(1);
      expect(own(syncQueue).some((o) => o.type === "PAYMENT_SAVED")).toBe(true);
    }
  }
  for (const row of [...orderItems, ...payments, ...syncQueue]) {
    expect(ids.has(row.orderId)).toBe(true);
  }
}

async function sellOne(page: Page) {
  await card(page, "Masala chai Tea").click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
}

test("20 offline sales survive a refresh and are listed", async ({ page, server }) => {
  await openPos(page, server);
  await server.goDown();
  for (let i = 0; i < 20; i++) await sellOne(page);
  await page.reload();
  await expect(page.getByText("Ticket is empty")).toBeVisible(); // still signed in

  const stored = await readStored(page);
  expect(stored.orders).toHaveLength(20);
  expect(stored.orders.every((o) => o.status === "PAID" && o.cashierName === "Cashier" && o.deviceId)).toBe(true);
  // PROCESSING while the terminal checks whether the server is back.
  expect(stored.syncQueue.every((o) => ["PENDING", "PROCESSING"].includes(o.status))).toBe(true);
  expect(new Set(stored.syncQueue.map((o) => o.operationId)).size).toBe(40);
  expectWholeOrders(stored);

  await page.goto(`${server.url}/order-summary`);
  await expect(page.getByText("40 not sent yet")).toBeVisible();
  await expect(page.getByText(/of 20 orders/)).toBeVisible();
});

test("a double click on Quick Pay makes one order", async ({ page, server }) => {
  await openPos(page, server);
  await card(page, "Masala chai Tea").click();
  await page.getByRole("button", { name: "Quick Pay" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
    button.click();
  });
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  const { orders, payments } = await readStored(page);
  expect(orders).toHaveLength(1);
  expect(payments).toHaveLength(1);
});

test("a cash payment stores what was handed over and the change", async ({ page, server, manager }) => {
  const rice = unique("Change Rice");
  await manager.addProduct(rice, 750_000);
  await openPos(page, server);
  await server.goDown();
  await card(page, rice).click();
  await page.getByRole("button", { name: "Payment" }).click();

  // Too little is refused, and typed cash counts without pressing OK.
  await page.keyboard.type("5000");
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText("The cash received is less than the total.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.keyboard.type("10000");
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText("Payment Successful!")).toBeVisible();
  await expect(page.getByText("2500.00").first()).toBeVisible();

  const { orders, payments } = await readStored(page);
  expect(orders).toMatchObject([{ status: "PAID", totalMinor: 750_000 }]);
  expect(payments).toMatchObject([{ method: "CASH", status: "CONFIRMED", tenderedMinor: 1_000_000, changeMinor: 250_000 }]);
});

test("a card payment is never shown or stored as successful", async ({ page, server }) => {
  await openPos(page, server);
  await server.goDown();
  await card(page, "Masala chai Tea").click();
  await page.getByRole("button", { name: "Payment" }).click();
  await page.getByRole("button", { name: "Other Payment" }).click();
  await page.getByRole("button", { name: "Card", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText("Payment Not Confirmed Yet")).toBeVisible();
  await expect(page.getByText("Payment Successful!")).toBeHidden();
  expect((await readStored(page)).payments).toMatchObject([{ method: "CARD", status: "PENDING" }]);

  // The cashier finds the order again, and can take cash after it failed.
  await page.goto(`${server.url}/order-summary`);
  await expect(page.getByText("Settled Paid").locator("..")).toContainText("₦0.00");
  await expect(page.getByText("Total Revenue")).toBeHidden();
  await page.getByRole("row").nth(1).click();
  await expect(page.getByText("Card (not confirmed)")).toBeVisible();
  await page.getByRole("button", { name: "Settle Order" }).click();
  await expect(page.getByText(/is waiting for payment/)).toBeVisible();
  await page.getByRole("button", { name: "Payment did not go through" }).click();
  await page.getByRole("button", { name: "Customer was not charged" }).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  const { orders, payments } = await readStored(page);
  expect(orders).toMatchObject([{ status: "PAID" }]);
  expect(payments.map((p) => p.status).sort()).toEqual(["CONFIRMED", "FAILED"]);
});

test("a table order is opened, extended and paid offline", async ({ page, server }) => {
  await openPos(page, server);
  await server.goDown();
  await page.goto(`${server.url}/sales-room`);
  await page.getByText("T 3", { exact: true }).click();
  await card(page, "Masala chai Tea").click();
  await page.getByRole("button", { name: "Order", exact: true }).click();
  await expect(page.getByText("Order Placed Successfully!")).toBeVisible();
  await page.getByRole("button", { name: /Return to Rooms/ }).click();

  await page.getByText("T 3", { exact: true }).click();
  await page.getByRole("button", { name: /Open in POS/ }).click();
  await expect(page.getByText("Table T 3")).toBeVisible();
  await card(page, "Spicy Pepper Soup").click();
  await page.getByRole("button", { name: "Order", exact: true }).click();
  await expect(page.getByText("Order Placed Successfully!")).toBeVisible();
  await page.getByRole("button", { name: /Return to Rooms/ }).click();

  // The same order again, with both items, in the same window.
  await page.getByText("T 3", { exact: true }).click();
  await expect(page.getByText("2 items")).toBeVisible();
  await page.getByRole("button", { name: /Open in POS/ }).click();
  await page.getByRole("button", { name: "Payment" }).click();
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText("Payment Successful!")).toBeVisible();
  await page.getByRole("button", { name: "New Order" }).click();
  await expect(page.getByText("Ticket is empty")).toBeVisible();

  const stored = await readStored(page);
  expect(stored.orders).toMatchObject([{ status: "PAID", tableName: "T 3" }]);
  expect(stored.orderItems).toHaveLength(2);
  expectWholeOrders(stored);
  await page.goto(`${server.url}/sales-room`);
  await page.getByText("T 3", { exact: true }).click();
  await page.waitForURL("**/quick-sales?mode=dine-in**"); // vacant again
});

test("locking keeps the open ticket, and only a real PIN opens it", async ({ page, server }) => {
  await openPos(page, server);
  await server.goDown();
  await card(page, "Masala chai Tea").click();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("halalbite-pos");
        open.onsuccess = () => {
          const tx = open.result.transaction("session", "readwrite");
          tx.objectStore("session").clear();
          tx.oncomplete = () => { open.result.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  // Screens notice changes made outside the app when they next load data.
  await expect(page.getByText("Enter PIN")).toBeVisible({ timeout: 40_000 });
  await page.keyboard.type("123"); // the demo PIN
  await page.keyboard.press("Enter");
  await expect(page.getByText("Incorrect PIN")).toBeVisible();
  await signIn(page);
  await expect(page.getByText("Ticket is empty")).toBeHidden();
  await expect(page.getByRole("button", { name: "Quick Pay" })).toBeEnabled();
});

test("a manager adds a cashier, who can then sell offline", async ({ page, server }) => {
  const { SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD } = await import("./pos");
  await connectTerminal(page, server);
  const name = unique("Bola");
  const pin = String(Math.floor(10_000_000 + Math.random() * 89_999_999));
  await page.getByRole("button", { name: "Add cashier" }).click();
  await page.getByLabel("Cashier name").fill(name);
  await page.getByLabel("New PIN (4 to 8 digits)").fill(pin);
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Manager password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Save cashier" }).click();
  await expect(page.getByText("The cashier can sign in now.")).toBeVisible();
  await server.goDown();
  await page.goto(`${server.url}/quick-sales`);
  await signIn(page, pin);
  await sellOne(page);
  expect((await readStored(page)).orders).toMatchObject([{ cashierName: name }]);
});

test("tax and discount are calculated and kept with the order", async ({ page, server, manager }) => {
  const dish = unique("Taxed Rice");
  await manager.addProduct(dish, 100_000);
  // Route the settings to this terminal only: other tests share the restaurant.
  await page.route("**/api/v1/catalog/changes**", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (body.settings) Object.assign(body.settings, { taxRateBps: 750, maxDiscountBps: 2000 });
    await route.fulfill({ response, json: body });
  });
  await openPos(page, server);
  await server.goDown();
  await card(page, dish).click();
  await page.getByLabel(/Discount/).fill("10");
  await expect(page.getByText("967.50")).toBeVisible();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  expect((await readStored(page)).orders).toMatchObject([
    { discountMinor: 10_000, taxMinor: 6_750, totalMinor: 96_750 },
  ]);
});

test("a browser killed while saving leaves only whole orders", async ({ server }) => {
  test.setTimeout(90_000);
  const profile = await mkdtemp(path.join(tmpdir(), "halalbite-crash-"));
  const launch = () => chromium.launchPersistentContext(profile, { channel: "chrome" });
  try {
    let context = await launch();
    let page = await context.newPage();
    await openPos(page, server);
    await server.goDown();
    let confirmed = 0;
    for (let round = 0; round < 3; round++) {
      // Sells as fast as the page allows, and counts the sales it confirmed.
      let shown = 0;
      await page.exposeFunction("saleConfirmed", () => { shown++; });
      await page.evaluate(() => {
        const button = (text: string) =>
          [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(text) && !b.disabled);
        let wasShown = false;
        setInterval(() => {
          const next = button("Next Order");
          if (next) {
            if (!wasShown) (window as unknown as { saleConfirmed(): void }).saleConfirmed();
            wasShown = true;
            next.click();
            return;
          }
          wasShown = false;
          const pay = button("Quick Pay");
          if (pay) pay.click();
          else [...document.querySelectorAll<HTMLElement>(".aspect-square")].at(-1)?.click();
        }, 4);
      });
      await expect.poll(() => shown, { timeout: 15_000 }).toBeGreaterThan(8 + round * 3);
      const closed = context.waitForEvent("close");
      await promisify(execFile)("pkill", ["-9", "-f", profile]);
      await closed;
      confirmed += shown;

      context = await launch();
      page = await context.newPage();
      await page.goto(`${server.url}/quick-sales`);
      await expect(page.getByText("Ticket is empty")).toBeVisible();
      const stored = await readStored(page);
      expectWholeOrders(stored);
      // Everything the cashier was told is saved, is saved.
      expect(stored.orders.length).toBeGreaterThanOrEqual(confirmed);
    }
    await context.close();
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
