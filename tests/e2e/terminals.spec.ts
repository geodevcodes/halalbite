import { randomUUID } from "node:crypto";
import { type Browser, expect, type Page } from "@playwright/test";
import { card, connectTerminal, type Manager, openPos, readStored, signIn, syncNow, test as base, unique } from "./pos";
import { UnreliableServer } from "./unreliable-server";

interface Terminal { page: Page; server: UnreliableServer }

/** A second device: its own browser storage, and a connection that fails separately. */
const test = base.extend<{ other: Terminal }>({
  other: async ({ browser }: { browser: Browser }, provide) => {
    const server = new UnreliableServer();
    await server.goUp();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await provide({ page: await context.newPage(), server });
    await context.close();
    await server.goDown();
  },
});

async function addTracked(manager: Manager, quantity: number) {
  const name = unique("Chicken");
  const product = await manager.addProduct(name, 150_000);
  await manager.send("POST", `/inventory/${product.id}/count`, { quantity, requestId: randomUUID() });
  return { name, id: product.id as string };
}

async function sell(page: Page, name: string, quantity: number) {
  for (let i = 0; i < quantity; i++) await card(page, name).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
}

const waitUntilSent = (page: Page) =>
  expect
    .poll(async () => (await readStored(page)).syncQueue.filter((o) => ["PENDING", "PROCESSING", "FAILED"].includes(o.status)).length, { timeout: 20_000 })
    .toBe(0);

const stockOf = async (manager: Manager, id: string) =>
  (await manager.send("GET", "/inventory")).find((l: { productId: string }) => l.productId === id).quantity;

test("two offline terminals sell the same product and the stock adds up", async ({ page, server, manager, other }) => {
  const { name, id } = await addTracked(manager, 30);
  await openPos(page, server);
  await openPos(other.page, other.server);
  await expect(card(page, name)).toContainText("30 left");
  await Promise.all([server.goDown(), other.server.goDown()]);
  await sell(page, name, 2);
  await sell(other.page, name, 3);
  // Each knows its own sales only.
  await expect(card(page, name)).toContainText("28 left");
  await expect(card(other.page, name)).toContainText("27 left");
  expect(await stockOf(manager, id)).toBe(30);

  await Promise.all([server.goUp(), other.server.goUp()]);
  await Promise.all([waitUntilSent(page), waitUntilSent(other.page)]);
  expect(await stockOf(manager, id)).toBe(25);
  const movements = await manager.send("GET", `/inventory/movements?productId=${id}`);
  const sales = movements.filter((m: { kind: string }) => m.kind === "SALE");
  expect(sales.map((m: { quantity: number }) => m.quantity).sort()).toEqual([-2, -3]);
  expect(new Set(sales.map((m: { deviceId: string }) => m.deviceId)).size).toBe(2);
  await Promise.all([syncNow(page), syncNow(other.page)]);
  await expect(card(page, name)).toContainText("25 left");
  await expect(card(other.page, name)).toContainText("25 left");
});

test("overselling is warned about, kept, and explained to the manager", async ({ page, server, manager, other }) => {
  const { name, id } = await addTracked(manager, 1);
  await openPos(page, server);
  await openPos(other.page, other.server);
  await other.server.goDown();
  await sell(page, name, 1);
  await waitUntilSent(page);
  await expect(card(page, name)).toContainText("Out of stock");
  await card(page, name).click(); // still possible, with a warning
  await expect(page.getByText(`Not enough in stock: ${name} (0 left)`)).toBeVisible();

  await sell(other.page, name, 1); // looks fine there: it is offline
  await other.server.goUp();
  await waitUntilSent(other.page);
  expect(await stockOf(manager, id)).toBe(-1);
  expect((await readStored(other.page)).orders).toMatchObject([{ status: "PAID" }]);
  await other.page.goto(`${other.server.url}/terminal`);
  await expect(other.page.getByText(`More ${name} was sold than was in stock (now -1)`, { exact: true })).toBeVisible();
});

test("BLOCK stops a terminal from selling what it does not have", async ({ page, server, manager }) => {
  const { name } = await addTracked(manager, 1);
  await openPos(page, server);
  await server.goDown();
  // Changed only here: the other tests share this restaurant's settings.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("halalbite-pos");
      open.onsuccess = () => resolve(open.result);
    });
    const store = db.transaction("settings", "readwrite").objectStore("settings");
    await new Promise<void>((resolve) => {
      const read = store.get("current");
      read.onsuccess = () => {
        store.put({ ...read.result, negativeStockPolicy: "BLOCK" }).onsuccess = () => resolve();
      };
    });
    db.close();
  });
  await page.reload();
  await card(page, name).click();
  await card(page, name).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText(`Only 1 more ${name} in stock.`)).toBeVisible();
  expect((await readStored(page)).orders).toHaveLength(0);
});

const table = (page: Page, name: string) => page.locator(".aspect-square").filter({ hasText: name });

async function orderAt({ page, server }: Terminal, name: string) {
  await page.goto(`${server.url}/sales-room`);
  await table(page, name).click();
  await card(page, "Masala chai Tea").click();
  await page.getByRole("button", { name: "Order", exact: true }).click();
  await expect(page.getByText("Order Placed Successfully!")).toBeVisible();
  await page.getByRole("button", { name: /Return to Rooms/ }).click();
}

test("two offline terminals take the same table; both see it and one moves", async ({ page, server, manager, other }) => {
  const [taken, free] = [unique("X"), unique("Y")];
  for (const name of [taken, free]) await manager.send("POST", "/tables", { name });
  for (const terminal of [{ page, server }, other]) {
    await connectTerminal(terminal.page, terminal.server, terminal === other ? "Terrace" : "Counter");
    await terminal.page.goto(`${terminal.server.url}/sales-room`);
    await signIn(terminal.page);
    await expect(table(terminal.page, taken)).toBeVisible();
    await terminal.server.goDown();
  }
  await orderAt({ page, server }, taken);
  await orderAt(other, taken);
  await Promise.all([server.goUp(), other.server.goUp()]);
  await Promise.all([waitUntilSent(page), waitUntilSent(other.page)]);

  const conflict = async () =>
    (await manager.send("GET", "/table-conflicts")).find((c: { tableName: string }) => c.tableName === taken);
  expect(await conflict()).toMatchObject({ status: "OPEN" });
  // Nobody presses anything: both screens find out.
  await syncNow(page);
  await syncNow(other.page);
  await expect(table(page, taken)).toContainText("2 orders");
  await expect(table(other.page, taken)).toContainText("2 orders");

  await table(page, taken).click();
  await expect(page.getByText(/on terminal Terrace is also at this table/)).toBeVisible();
  await page.getByRole("button", { name: "Move to another table" }).click();
  await page.getByRole("button", { name: `Move to ${free}` }).click();
  await waitUntilSent(page);
  await expect.poll(conflict).toMatchObject({ status: "RESOLVED", resolution: "MOVED" });
  expect((await readStored(page)).orders).toMatchObject([{ status: "OPEN", tableName: free }]);
  expect((await readStored(other.page)).orders).toMatchObject([{ status: "OPEN", tableName: taken }]);
  await syncNow(other.page);
  await expect(table(other.page, taken)).toContainText("1");
  await expect(table(other.page, taken)).not.toContainText("2 orders");
  await expect(table(other.page, free)).toContainText("#");
});

test("a table taken on another terminal is shown before anyone sits down", async ({ page, server, manager, other }) => {
  const name = unique("Z");
  await manager.send("POST", "/tables", { name });
  await connectTerminal(other.page, other.server, "Terrace");
  await other.page.goto(`${other.server.url}/sales-room`);
  await signIn(other.page);
  await orderAt(other, name);
  await waitUntilSent(other.page);
  await connectTerminal(page, server);
  await page.goto(`${server.url}/sales-room`);
  await signIn(page);
  await table(page, name).click();
  await expect(page.getByText(/on terminal Terrace is at this table/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Open in POS/ })).toBeHidden();
  await expect(page.getByRole("button", { name: "Start another order at this table" })).toBeVisible();
});
