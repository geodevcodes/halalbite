import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import Dexie from "dexie";
import type { CatalogChanges } from "@/lib/catalog/api";
import { applyCatalogChanges, saveRegistration } from "@/lib/catalog/store";
import { type LocalSettings, PosDatabase } from "@/lib/db/pos-db";
import { readStock, storeLevel } from "@/lib/inventory/stock";
import { moveOrder, saveTicket, type Ticket } from "@/lib/orders/store";
import type { OperationResult, SendOperations } from "@/lib/sync/api";
import { sendWaitingSales } from "@/lib/sync/engine";

const NOW = 1_800_000_000_000;
const SETTINGS: LocalSettings = {
  id: "current", currency: "NGN", taxRateBps: 0, pricesIncludeTax: false, maxDiscountBps: 0,
  negativeStockPolicy: "WARN", receiptAddress: "", receiptPhone: "", receiptFooter: "", revision: 1,
};

/** Dexie returns its own promise type, which expect() does not recognise. */
const settle = async <T>(work: () => PromiseLike<T>) => await work();

async function newTerminal(policy: LocalSettings["negativeStockPolicy"] = "WARN") {
  const db = new PosDatabase(randomUUID());
  await saveRegistration(db, {
    id: "d1", name: "Counter", number: 1, lastOrderNumber: 0,
    restaurant: { id: "r1", name: "HalalBite" },
  });
  await db.staff.put({ id: "s1", name: "Amina", role: "CASHIER", pinHash: "", revision: 1 });
  await db.settings.put({ ...SETTINGS, negativeStockPolicy: policy });
  await db.session.put({ id: "current", staffId: "s1", startedAt: NOW, lastActiveAt: NOW });
  await db.inventoryLevels.put({ productId: "chicken", quantity: 30, revision: 1 });
  return db;
}

const line = (quantity: number, productId = "chicken") => ({
  productId, name: productId, unitPriceMinor: 100_000, quantity,
});

const ticket = (quantity: number, overrides: Partial<Ticket> = {}): Ticket => ({
  localId: randomUUID(), baseVersion: null, type: "Quick Sales", tableId: null, tableName: null,
  customerName: "", customerPhone: "", catalogRevision: 1,
  pricing: { taxRateBps: 0, pricesIncludeTax: false }, discountBps: 0,
  lines: [line(quantity)],
  ...overrides,
});

const chicken = async (db: PosDatabase) => (await readStock(db)).get("chicken");

const accept = (levels: OperationResult["inventoryLevels"]): SendOperations => async (operations) =>
  operations.map(({ operationId }) => ({
    operationId, status: "SYNCED", serverId: "x", message: null, issues: [], inventoryLevels: levels,
  }));

test("a sale lowers this terminal's stock at once and records why", async () => {
  const db = await newTerminal();
  const { order } = await saveTicket(db, ticket(2), null, NOW);
  expect(await chicken(db)).toBe(28);
  const [operation] = await db.syncQueue.toArray();
  expect(await db.inventoryMovements.toArray()).toMatchObject([{
    productId: "chicken", quantity: -2, orderId: order.localId, orderNumber: order.number,
    deviceId: "d1", operationId: operation.operationId, syncStatus: "PENDING",
  }]);
  // The server's own figure is never edited here.
  expect((await db.inventoryLevels.get("chicken"))?.quantity).toBe(30);
});

test("changing an order moves only the difference", async () => {
  const db = await newTerminal();
  const first = ticket(5);
  await saveTicket(db, first, null, NOW);
  await saveTicket(db, { ...first, baseVersion: 1, lines: [line(2)] }, null, NOW);
  expect(await chicken(db)).toBe(28);
  await saveTicket(db, { ...first, baseVersion: 2, lines: [line(1, "rice")] }, null, NOW);
  expect(await chicken(db)).toBe(30);
});

test("the server's figure replaces the estimate without counting a sale twice", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(2), null, NOW);
  // Another terminal sold 3 in the meantime.
  await sendWaitingSales(db, accept([{ productId: "chicken", quantity: 25, revision: 3 }]), () => NOW);
  expect(await chicken(db)).toBe(25);
  await saveTicket(db, ticket(1), null, NOW);
  expect(await chicken(db)).toBe(24);
});

test("a sale that was not accepted still counts here", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(2), null, NOW);
  const refuse: SendOperations = async (operations) =>
    operations.map(({ operationId }) => ({
      operationId, status: "REJECTED", serverId: null, message: "No", issues: [], inventoryLevels: [],
    }));
  await sendWaitingSales(db, refuse, () => NOW);
  expect(await chicken(db)).toBe(28);
});

test("an older figure cannot replace a newer one", async () => {
  const db = await newTerminal();
  await storeLevel(db, { productId: "chicken", quantity: 20, revision: 9 });
  await storeLevel(db, { productId: "chicken", quantity: 30, revision: 8 });
  expect(await chicken(db)).toBe(20);
});

test("BLOCK refuses what is not in stock and saves nothing", async () => {
  const db = await newTerminal("BLOCK");
  await expect(settle(() => saveTicket(db, ticket(31), null, NOW))).rejects.toThrow("Only 30 more chicken");
  for (const table of [db.orders, db.orderItems, db.syncQueue, db.inventoryMovements]) {
    expect(await table.count()).toBe(0);
  }
  const all = ticket(30);
  await saveTicket(db, all, null, NOW);
  await expect(settle(() => saveTicket(db, ticket(1), null, NOW))).rejects.toThrow("out of stock");
  // What an order already took does not stop it from being paid.
  await saveTicket(db, { ...all, baseVersion: 1 }, { method: "CASH", tenderedMinor: 3_000_000 }, NOW);
  // Products whose stock is not tracked are never blocked.
  await saveTicket(db, ticket(1, { lines: [line(500, "rice")] }), null, NOW);
});

test("WARN and ALLOW let the sale go through", async () => {
  for (const policy of ["WARN", "ALLOW"] as const) {
    const db = await newTerminal(policy);
    await saveTicket(db, ticket(31), null, NOW);
    expect(await chicken(db)).toBe(-1);
  }
});

test("other terminals' tables are replaced, and untracked stock disappears", async () => {
  const db = await newTerminal();
  const open = {
    orderId: "o9", orderNumber: "2-0001", tableId: "t1", deviceName: "Terrace",
    totalMinor: 100, itemCount: 1, placedAt: NOW,
  };
  const changes = (overrides: Partial<CatalogChanges>): CatalogChanges => ({
    device: { id: "d1", name: "Counter", number: 1, lastOrderNumber: 0 },
    restaurant: { id: "r1", name: "HalalBite" },
    since: 0, revision: 1, isFullSnapshot: false, hasMore: false,
    categories: [], products: [], tables: [], settings: null, inventoryLevels: [], staff: [], openTables: [], settledPayments: [], resolvedOperationIds: [],
    ...overrides,
  });
  await applyCatalogChanges(db, changes({ openTables: [open] }));
  expect(await db.openTables.toArray()).toEqual([open]);
  await applyCatalogChanges(db, changes({
    since: 1, revision: 2,
    inventoryLevels: [{ productId: "chicken", quantity: 30, revision: 2, isDeleted: true }],
  }));
  expect(await db.openTables.count()).toBe(0);
  expect(await chicken(db)).toBeUndefined();
});

test("moving an order keeps everything else and tells the server", async () => {
  const db = await newTerminal();
  const { order } = await saveTicket(db, ticket(2, { type: "Dine In", tableId: "t1", tableName: "T 1" }), null, NOW);
  const other = await saveTicket(db, ticket(1, { type: "Dine In", tableId: "t2", tableName: "T 2" }), null, NOW);
  await expect(settle(() => moveOrder(db, order.localId, { id: "t2", name: "T 2" }, NOW)))
    .rejects.toThrow(`already has order ${other.order.number}`);
  const moved = await moveOrder(db, order.localId, { id: "t3", name: "T 3" }, NOW);
  expect(moved).toMatchObject({ number: order.number, totalMinor: order.totalMinor, tableId: "t3", version: 2 });
  expect(await db.orderItems.where("orderId").equals(order.localId).count()).toBe(1);
  expect(await chicken(db)).toBe(27); // moving takes no stock
  const last = await db.syncQueue.orderBy("sequence").last();
  expect(last).toMatchObject({ type: "ORDER_SAVED", payload: { order: { tableId: "t3", version: 2 } } });
});

test("upgrading keeps unsent sales and counts them once", async () => {
  // A database as the previous version left it, filled by the real code.
  const db = await newTerminal();
  const changed = ticket(2);
  await saveTicket(db, changed, null, NOW);
  await sendWaitingSales(db, accept([]), () => NOW);
  await saveTicket(db, { ...changed, baseVersion: 1, lines: [line(5)] }, null, NOW);
  await saveTicket(db, ticket(4), { method: "CASH", tenderedMinor: 400_000 }, NOW);
  const added = ["inventoryMovements", "openTables"];
  const oldTables = db.tables.filter((table) => !added.includes(table.name));

  const old = new Dexie(randomUUID());
  old.version(3).stores(Object.fromEntries(
    oldTables.map(({ name, schema }) => [name, [schema.primKey, ...schema.indexes].map((i) => i.src).join(",")]),
  ));
  for (const table of oldTables) await old.table(table.name).bulkAdd(await table.toArray());
  old.close();

  const upgraded = new PosDatabase(old.name);
  expect(await upgraded.orders.count()).toBe(2);
  expect(await upgraded.payments.count()).toBe(1);
  expect(await upgraded.syncQueue.toArray()).toEqual(await db.syncQueue.toArray());
  const quantities = (await upgraded.inventoryMovements.toArray()).map((m) => m.quantity);
  // 2 of the first order's 5 were already sent.
  expect(quantities.sort()).toEqual([-3, -4]);
});
