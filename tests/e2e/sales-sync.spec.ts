import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { chromium, expect, type Page } from "@playwright/test";
import {
  card, type Manager, openPos, readStored, SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD, syncNow, test,
} from "./pos";

interface Received { operationId: string; type: string; status: string; serverId: string; orderLocalId: string }

async function sell(page: Page, count = 1) {
  for (let i = 0; i < count; i++) {
    await card(page, "Masala chai Tea").click();
    await page.getByRole("button", { name: "Quick Pay" }).click();
    await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
    await page.getByRole("button", { name: "Next Order" }).click();
    await expect(page.getByText("Ticket is empty")).toBeVisible();
  }
}

const waitUntilSent = (page: Page) =>
  expect
    .poll(async () => (await readStored(page)).syncQueue.filter((o) => o.status !== "SYNCED").length, { timeout: 20_000 })
    .toBe(0);

/** The server must have each of this terminal's operations exactly once. */
async function expectReceivedOnce(page: Page, manager: Manager, orderCount: number) {
  const stored = await readStored(page);
  expect(stored.orders).toHaveLength(orderCount);
  const received: Received[] = await manager.send("GET", `/sync/operations?deviceId=${stored.orders[0].deviceId}`);
  expect(received.map((o) => o.operationId).sort()).toEqual(stored.syncQueue.map((o) => o.operationId).sort());
  expect(received.every((o) => o.status === "SYNCED")).toBe(true);
  const orders = received.filter((o) => o.type === "ORDER_SAVED");
  expect(new Set(orders.map((o) => o.serverId)).size).toBe(orderCount);
}

const syncRequests = (requests: string[]) => requests.filter((url) => url.includes("/sync/operations")).length;

test("20 offline sales reach the server exactly once after reconnecting", async ({ page, server, manager }) => {
  await openPos(page, server);
  await server.goDown();
  await sell(page, 20);
  await server.goUp();
  // Nothing is pressed: the terminal notices by itself.
  await waitUntilSent(page);
  await expectReceivedOnce(page, manager, 20);
  await page.goto(`${server.url}/order-summary`);
  await expect(page.getByText("All sales sent")).toBeVisible();
});

test("an unreachable server is not asked all the time", async ({ page, server }) => {
  await openPos(page, server);
  await server.goDown();
  let attempts = 0;
  page.on("request", (request) => {
    if (request.url().includes("/sync/operations")) attempts++;
  });
  await sell(page, 2);
  await page.waitForTimeout(8_000);
  // Once per sale, then after about 2, 4 and 8 seconds.
  expect(attempts).toBeGreaterThanOrEqual(3);
  expect(attempts).toBeLessThanOrEqual(8);
});

test("sales are not duplicated when the server's answers get lost", async ({ page, server, manager }) => {
  await openPos(page, server);
  server.loseAnswersFor = "/sync/operations";
  await sell(page, 3);
  await expect.poll(() => syncRequests(server.requests)).toBeGreaterThan(2);
  const { syncQueue, orders } = await readStored(page);
  expect(syncQueue.some((o) => o.status === "SYNCED")).toBe(false);
  // The server has them already; the terminal cannot know that.
  await expect
    .poll(async () => (await manager.send("GET", `/sync/operations?deviceId=${orders[0].deviceId}`)).length)
    .toBe(6);
  server.loseAnswersFor = null;
  await waitUntilSent(page);
  await expectReceivedOnce(page, manager, 3);
});

test("a connection lost while sending loses nothing", async ({ page, server, manager }) => {
  await openPos(page, server);
  await server.goDown();
  await sell(page, 5);
  server.apiDelayMs = 1_500;
  await server.goUp();
  await syncNow(page);
  await expect.poll(async () => (await readStored(page)).syncQueue.some((o) => o.status === "PROCESSING")).toBe(true);
  await server.goDown();
  await sell(page, 2); // the cashier keeps working
  await expect.poll(async () => (await readStored(page)).syncQueue.every((o) => o.status === "PENDING")).toBe(true);
  server.apiDelayMs = 0;
  await server.goUp();
  await waitUntilSent(page);
  await expectReceivedOnce(page, manager, 7);
});

test("a Wi-Fi login page is not mistaken for the server", async ({ page, server, manager }) => {
  await openPos(page, server);
  server.captivePortalHtml = "<html>Log in to Wi-Fi</html>";
  await sell(page);
  await expect.poll(() => syncRequests(server.requests)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect((await readStored(page)).syncQueue.every((o) => o.status !== "SYNCED")).toBe(true);
  server.captivePortalHtml = null;
  await waitUntilSent(page);
  await expectReceivedOnce(page, manager, 1);
});

test("two windows do not send the same sale twice", async ({ page, server, manager }) => {
  await openPos(page, server);
  const other = await page.context().newPage();
  await other.goto(`${server.url}/quick-sales`);
  await expect(other.getByText("Ticket is empty")).toBeVisible();
  server.apiDelayMs = 300; // long enough for the windows to overlap
  server.requests = [];
  await Promise.all([sell(page, 2), sell(other, 2)]);
  await waitUntilSent(page);
  await expectReceivedOnce(page, manager, 4);
  const attempts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("halalbite-pos");
      open.onsuccess = () => resolve(open.result);
    });
    const rows = await new Promise<{ attempts: number }[]>((resolve) => {
      const all = db.transaction("syncQueue").objectStore("syncQueue").getAll();
      all.onsuccess = () => resolve(all.result);
    });
    db.close();
    return rows.map((row) => row.attempts);
  });
  expect(attempts).toEqual(Array(8).fill(1));
});

test("a refused sale is shown with its reason and can be retried", async ({ page, server, manager }) => {
  await openPos(page, server);
  await page.route("**/api/v1/sync/operations", async (route) => {
    const { operations } = route.request().postDataJSON();
    await route.fulfill({
      json: {
        results: operations.map((o: { operationId: string }) => ({
          operationId: o.operationId, status: "REJECTED", serverId: null, message: "The order total is not correct", issues: [], inventoryLevels: [],
        })),
      },
    });
  });
  await sell(page);
  await page.goto(`${server.url}/order-summary`);
  await page.getByRole("link", { name: /could not be sent/ }).click();
  await expect(page.getByText("The order total is not correct").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /delete|remove|discard/i })).toHaveCount(0);
  await page.unroute("**/api/v1/sync/operations");
  await page.getByRole("button", { name: "Send sales now" }).click();
  await expect(page.getByText("All sales are sent.")).toBeVisible();
  await waitUntilSent(page);
  await expectReceivedOnce(page, manager, 1);
});

test("a disconnected terminal keeps its sales and sends them once reconnected", async ({ page, server, manager }) => {
  await openPos(page, server);
  await server.goDown();
  await sell(page, 2);
  const { deviceId } = (await readStored(page)).orders[0];
  await manager.send("DELETE", `/devices/${deviceId}`);
  await server.goUp();
  await page.goto(`${server.url}/terminal`);
  await expect(page.getByText("Reconnect this terminal")).toBeVisible();
  expect((await readStored(page)).syncQueue.some((o) => o.status === "SYNCED")).toBe(false);
  await page.getByLabel("Terminal name").fill("Counter");
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await waitUntilSent(page);
  await expectReceivedOnce(page, manager, 2);
});

test("a browser killed while sending continues after a restart", async ({ server, manager }) => {
  const profile = await mkdtemp(path.join(tmpdir(), "halalbite-sync-crash-"));
  const launch = () => chromium.launchPersistentContext(profile, { channel: "chrome" });
  try {
    let context = await launch();
    let page = await context.newPage();
    await openPos(page, server);
    // Chrome takes up to 30 seconds to write cookies to the disk, or does it
    // when it closes. This terminal was connected longer ago than that.
    await context.close();
    context = await launch();
    page = await context.newPage();
    await page.goto(`${server.url}/quick-sales`);
    await expect(page.getByText("Ticket is empty")).toBeVisible();
    await server.goDown();
    await sell(page, 5);
    server.apiDelayMs = 5_000; // the server has the sales, its answer is on the way
    await server.goUp();
    await syncNow(page);
    await expect.poll(async () => (await readStored(page)).syncQueue.some((o) => o.status === "PROCESSING")).toBe(true);
    const { deviceId } = (await readStored(page)).orders[0];
    await expect.poll(async () => (await manager.send("GET", `/sync/operations?deviceId=${deviceId}`)).length).toBe(10);
    const closed = context.waitForEvent("close");
    await promisify(execFile)("pkill", ["-9", "-f", profile]);
    await closed;

    server.apiDelayMs = 0;
    context = await launch();
    page = await context.newPage();
    await page.goto(`${server.url}/quick-sales`);
    await waitUntilSent(page);
    await expectReceivedOnce(page, manager, 5);
    await context.close();
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
