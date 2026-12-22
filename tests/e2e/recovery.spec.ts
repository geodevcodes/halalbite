import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { card, openPos, readStored, SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD, syncNow, test, unique } from "./pos";
import type { UnreliableServer } from "./unreliable-server";

/**
 * Stands in for the print dialog, which tests cannot operate. It keeps what
 * would be on the paper. A broken printer makes window.print() throw.
 */
async function watchPrinting(page: Page) {
  await page.addInitScript(() => {
    const state = Object.assign(window, { papers: [] as string[], isPrinterBroken: false });
    window.print = () => {
      if (state.isPrinterBroken) throw new Error("No printer");
      state.papers.push(document.querySelector<HTMLElement>(".print-area")?.textContent ?? "whole page");
      setTimeout(() => window.dispatchEvent(new Event("afterprint")), 50);
    };
  });
}

const papers = (page: Page) => page.evaluate(() => (window as unknown as { papers: string[] }).papers);
const breakPrinter = (page: Page, isBroken: boolean) =>
  page.evaluate((value) => Object.assign(window, { isPrinterBroken: value }), isBroken);

const indicator = (page: Page, label: string) => page.getByRole("button", { name: `Connection: ${label}`, exact: true });
const printing = (page: Page) => page.getByRole("status", { name: "Printing" });

async function payCash(page: Page, name = "Masala chai Tea") {
  await card(page, name).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
}

async function payByCard(page: Page) {
  await card(page, "Masala chai Tea").click();
  await page.getByRole("button", { name: "Payment" }).click();
  await page.getByRole("button", { name: "Other Payment" }).click();
  await page.getByRole("button", { name: "Card", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText("Payment Not Confirmed Yet")).toBeVisible();
}

async function openManager(page: Page, server: UnreliableServer) {
  await page.goto(`${server.url}/manager`);
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

test("receipts print offline, from the stored order, and can be reprinted", async ({ page, server }) => {
  await watchPrinting(page);
  await openPos(page, server);
  await server.goDown();
  await payCash(page);
  const { orders: [order] } = await readStored(page);
  await page.getByRole("button", { name: /^Print$/ }).click();
  await expect(printing(page)).toContainText(`Did the receipt for order #${order.number} print?`);
  const [paper] = await papers(page);
  for (const text of [`ORDER #${order.number}`, "Masala chai Tea", "Subtotal", "TOTAL", "Cash", "StatusPAID"]) {
    expect(paper).toContain(text);
  }
  await printing(page).getByRole("button", { name: "It printed" }).click();

  // After a restart, still offline.
  await page.goto(`${server.url}/order-summary`);
  await page.getByRole("row").nth(1).click();
  await page.getByRole("button", { name: /Print/ }).last().click();
  await expect(page.locator(".receipt-paper")).toContainText(`ORDER #${order.number}`);
  await page.getByRole("button", { name: /Print/ }).last().click();
  await expect.poll(() => papers(page)).toHaveLength(1);
  expect((await papers(page))[0]).toContain("COPY 2");
});

test("a broken printer loses nothing, and the receipt prints later", async ({ page, server }) => {
  await watchPrinting(page);
  await openPos(page, server);
  await server.goDown();
  await payCash(page);
  await breakPrinter(page, true);
  await page.getByRole("button", { name: /^Print$/ }).click();
  await expect(printing(page)).toContainText("is saved. Check the printer");
  expect((await readStored(page)).orders).toMatchObject([{ status: "PAID" }]);
  expect((await readStored(page)).payments).toMatchObject([{ status: "CONFIRMED" }]);

  await page.goto(`${server.url}/order-summary`); // the printer works again
  const unprinted = page.getByRole("region", { name: "Not printed" });
  await unprinted.getByRole("button", { name: /Receipt/ }).click();
  await expect.poll(() => papers(page)).toHaveLength(1);
  expect((await papers(page))[0]).not.toContain("COPY");
  await expect(unprinted).toBeHidden();
});

test("only the paper is printed, not the app around it", async ({ page, server }) => {
  await openPos(page, server);
  await payCash(page);
  // Printing stays "open" here, so the printed page can be looked at.
  await page.evaluate(() => { window.print = () => undefined; });
  await page.getByRole("button", { name: /^Print$/ }).click();
  await expect(page.locator(".print-area")).toHaveCount(1);
  await expect(page.locator(".print-area")).toBeHidden(); // on screen
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 302, height: 900 }); // 80 mm
  await expect(page.locator(".print-area")).toBeVisible();
  await expect(page.locator(".desktop-app")).toBeHidden();
  await expect(page.locator(".desktop-only-notice")).toBeHidden();
  const width = await page.locator(".receipt-paper").evaluate((paper) => paper.scrollWidth);
  expect(width).toBeLessThanOrEqual(302);
});

test("the indicator follows the server, not the browser's network", async ({ page, server }) => {
  await openPos(page, server);
  await expect(indicator(page, "Online")).toBeVisible();
  await server.goDown(); // navigator.onLine stays true
  await syncNow(page);
  await expect(indicator(page, "Offline")).toBeVisible();
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  await payCash(page);
  await page.getByRole("button", { name: "Next Order" }).click();
  await indicator(page, "Offline").click();
  const details = page.getByRole("dialog", { name: "Connection details" });
  await expect(details).toContainText("Orders to send1");
  await expect(details).toContainText("Payments to send1");
  await server.goUp();
  await details.getByRole("button", { name: "Sync now" }).click();
  await expect(details).toContainText("Orders to send0");
  await expect(indicator(page, "Online")).toBeVisible();
});

test("a Wi-Fi login page counts as offline", async ({ page, server }) => {
  await openPos(page, server);
  await expect(indicator(page, "Online")).toBeVisible();
  server.captivePortalHtml = "<h1>Hotel Wi-Fi</h1>";
  await syncNow(page);
  await expect(indicator(page, "Offline")).toBeVisible();
  server.captivePortalHtml = null;
  await syncNow(page);
  await expect(indicator(page, "Online")).toBeVisible();
});

test("a manager confirms a card payment, and only then is it paid", async ({ page, server }) => {
  await openPos(page, server);
  await payByCard(page);
  await expect.poll(async () => (await readStored(page)).payments).toMatchObject([{ method: "CARD", status: "PENDING" }]);
  const { orders: [order] } = await readStored(page);
  expect(order.status).toBe("AWAITING_PAYMENT");
  await expect.poll(async () => (await readStored(page)).syncQueue.every((o) => o.status === "SYNCED")).toBe(true);

  await openManager(page, server);
  await page.getByRole("button", { name: "Payments", exact: true }).click();
  const entry = page.getByRole("listitem").filter({ hasText: `Order #${order.number}` });
  await entry.getByRole("button", { name: "Money was received" }).click();
  await entry.getByLabel("Transaction number").fill(unique("SLIP"));
  await entry.getByRole("button", { name: "Confirm payment" }).click();
  await expect(entry).toBeHidden();
  await expect.poll(async () => (await readStored(page)).orders).toMatchObject([{ status: "PAID" }]);
  expect((await readStored(page)).payments).toMatchObject([{ status: "CONFIRMED" }]);
});

test("a manager counts stock and closes the sale that oversold it", async ({ page, server, manager }) => {
  const name = unique("Goat");
  const product = await manager.addProduct(name, 100_000);
  await manager.send("POST", `/inventory/${product.id}/count`, { quantity: 1, requestId: randomUUID() });
  await openPos(page, server);
  await card(page, name).click();
  await payCash(page, name);
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect.poll(async () => (await readStored(page)).syncQueue.map((o) => o.status)).toContain("REQUIRES_RECONCILIATION");

  await openManager(page, server);
  const flagged = page
    .getByRole("listitem")
    .filter({ hasText: `More ${name} was sold than was in stock` })
    .filter({ has: page.getByRole("button") });
  await flagged.getByRole("button", { name: "Mark as checked" }).click();
  await expect(page.getByText(`More ${name} was sold`)).toBeHidden();
  await expect.poll(async () => (await readStored(page)).syncQueue.every((o) => o.status === "SYNCED")).toBe(true);

  await page.getByRole("button", { name: "Stock", exact: true }).click();
  await page.getByLabel("Search products").fill(name);
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByLabel("Quantity").fill("7");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Show history" }).click();
  await expect(page.getByRole("row", { name: /Count/ }).first()).toContainText("7");
  await page.goto(`${server.url}/quick-sales`);
  await expect(card(page, name)).toContainText("7 left");
});

test("manager access is not stored and ends with the page", async ({ page, server }) => {
  await openPos(page, server);
  await openManager(page, server);
  const stored = await page.evaluate(async () => {
    const databases = await indexedDB.databases();
    const contents: unknown[] = [{ ...localStorage }, { ...sessionStorage }];
    for (const { name } of databases) {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const open = indexedDB.open(name!);
        open.onsuccess = () => resolve(open.result);
      });
      for (const store of db.objectStoreNames) {
        contents.push(await new Promise((resolve) => {
          const all = db.transaction(store).objectStore(store).getAll();
          all.onsuccess = () => resolve(all.result);
        }));
      }
      db.close();
    }
    return JSON.stringify(contents);
  });
  expect(stored).toContain("Counter"); // really read something
  expect(stored).not.toContain("eyJ"); // no access token
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await server.goDown();
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("The server cannot be reached")).toBeVisible();
});
