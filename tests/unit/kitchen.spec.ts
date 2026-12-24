import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { saveRegistration } from "@/lib/catalog/store";
import { PosDatabase, type LocalKitchenTicket } from "@/lib/db/pos-db";
import type { KitchenAnswer } from "@/lib/kitchen/api";
import {
  exchangeKitchen,
  finishTicket,
  type KitchenTicket,
  readKitchen,
  recallTicket,
  startCooking,
  togglePlated,
} from "@/lib/kitchen/store";
import { saveTicket, type Ticket } from "@/lib/orders/store";
import { readLocalReport } from "@/lib/reports/local";
import { rangeOf } from "@/lib/reports/period";

const HOUR = 60 * 60_000;
const NOON = new Date(2026, 10, 7, 12).getTime();

async function newTerminal(restaurantId = "r1") {
  const db = new PosDatabase(randomUUID());
  await saveRegistration(db, {
    id: "d1", name: "Counter", number: 1, lastOrderNumber: 0,
    restaurant: { id: restaurantId, name: "HalalBite" },
  });
  await db.staff.put({ id: "s1", name: "Amina", role: "CASHIER", pinHash: "x", revision: 1 });
  await db.settings.put({
    id: "current", currency: "NGN", taxRateBps: 0, pricesIncludeTax: false, maxDiscountBps: 0,
    negativeStockPolicy: "ALLOW", receiptAddress: "", receiptPhone: "", receiptFooter: "", revision: 1,
  });
  await db.categories.put({ id: "c1", name: "Grill", sortOrder: 1, revision: 1 });
  await db.products.put({
    id: "p1", categoryId: "c1", name: "Suya", priceMinor: 100_000, imageUrl: null, isAvailable: true, revision: 1,
  });
  return db;
}

const line = (productId: string, quantity: number) => ({
  productId, name: productId === "p1" ? "Suya" : "Tea", unitPriceMinor: 100_000, quantity,
});

async function sell(db: PosDatabase, now: number, changes: Partial<Ticket> = {}, isPaid = false) {
  await db.session.put({ id: "current", staffId: "s1", startedAt: now, lastActiveAt: now });
  const { order } = await saveTicket(
    db,
    {
      localId: randomUUID(), baseVersion: null, type: "Dine In", tableId: null, tableName: null,
      customerName: "", customerPhone: "", catalogRevision: 1,
      pricing: { taxRateBps: 0, pricesIncludeTax: false }, discountBps: 0,
      lines: [line("p1", 2)],
      ...changes,
    },
    isPaid ? { method: "CASH", tenderedMinor: 10_000_000 } : null,
    now,
  );
  return order;
}

const kitchen = async (db: PosDatabase, now = NOON) =>
  (await readKitchen(db, now)) as KitchenTicket[];

const nothing = async (): Promise<KitchenAnswer> => ({ orders: [] });

test("steps are stored here and never change the sale", async () => {
  const db = await newTerminal();
  const { localId } = await sell(db, NOON);
  const before = JSON.stringify([await db.orders.toArray(), await db.syncQueue.toArray()]);
  await startCooking(db, localId, NOON);
  expect((await kitchen(db))[0].status).toBe("cooking");
  await finishTicket(db, (await kitchen(db))[0], NOON + 1);
  expect((await kitchen(db))[0].status).toBe("completed");
  await recallTicket(db, localId);
  const [ticket] = await kitchen(db);
  expect([ticket.status, ticket.items[0].isReady]).toEqual(["cooking", false]);
  expect(JSON.stringify([await db.orders.toArray(), await db.syncQueue.toArray()])).toBe(before);
});

test("an enlarged order comes back with only what is still to be made", async () => {
  const db = await newTerminal();
  const order = await sell(db, NOON);
  await finishTicket(db, (await kitchen(db))[0], NOON + 1);
  await sell(db, NOON + 2, {
    localId: order.localId, baseVersion: order.version, lines: [line("p1", 3), line("p2", 1)],
  });
  const [ticket] = await kitchen(db);
  expect(ticket).toMatchObject({ status: "queued", isReopened: true, waitingSince: NOON + 1 });
  expect(ticket.items.map((i) => [i.name, i.quantity, i.madeBefore])).toEqual([["Suya", 1, 2], ["Tea", 1, 0]]);
});

test("something added while a cook presses done is not marked as made", async () => {
  const db = await newTerminal();
  const order = await sell(db, NOON);
  const [shown] = await kitchen(db);
  await sell(db, NOON + 1, {
    localId: order.localId, baseVersion: order.version, lines: [line("p1", 2), line("p2", 1)],
  });
  await finishTicket(db, shown, NOON + 2);
  expect((await kitchen(db))[0]).toMatchObject({ status: "queued", isReopened: true });
});

test("old orders disappear unless they are unpaid", async () => {
  const db = await newTerminal();
  await sell(db, NOON - 30 * HOUR, {}, true);
  const unpaid = await sell(db, NOON - 29 * HOUR);
  const recent = await sell(db, NOON - HOUR, {}, true);
  expect((await kitchen(db)).map((t) => t.orderId)).toEqual([unpaid.localId, recent.localId]);
});

test("a step stays until the server has the order, also when the answer is lost", async () => {
  const db = await newTerminal();
  const { localId } = await sell(db, NOON);
  await startCooking(db, localId, NOON);
  const lost = async () => { throw new TypeError("Failed to fetch"); };
  const failure = await exchangeKitchen(db, lost).then(() => null, (error) => error);
  expect(failure).toBeInstanceOf(TypeError);
  await exchangeKitchen(db, nothing);
  expect((await kitchen(db))[0].status).toBe("cooking");

  let sent: LocalKitchenTicket[] = [];
  const send = async (changes: LocalKitchenTicket[]): Promise<KitchenAnswer> => {
    sent = changes;
    const [{ order }] = await kitchen(db);
    return {
      orders: [{ ...order, ticket: { status: "COOKING", plated: [], startedAt: NOON, doneAt: null, version: 1 } }],
    };
  };
  await exchangeKitchen(db, send);
  expect(sent).toHaveLength(1);
  await exchangeKitchen(db, send);
  expect(sent).toHaveLength(0);
});

test("a step taken while a request is on its way is not lost", async () => {
  const db = await newTerminal();
  const { localId } = await sell(db, NOON);
  await startCooking(db, localId, NOON);
  await exchangeKitchen(db, async () => {
    const [ticket] = await kitchen(db);
    await finishTicket(db, ticket, NOON + 5);
    return {
      orders: [{ ...ticket.order, ticket: { status: "COOKING", plated: [], startedAt: NOON, doneAt: null, version: 7 } }],
    };
  });
  expect((await kitchen(db))[0].status).toBe("completed");
  expect(await db.kitchenTickets.get(localId)).toMatchObject({ version: 7, unsentChangeId: expect.any(String) });
});

test("other terminals' orders are shown, and removed with the restaurant", async () => {
  const db = await newTerminal();
  const theirs = {
    orderId: randomUUID(), number: "2-1", type: "Delivery" as const, tableName: null, customerName: "Musa",
    cashierName: "Bola", deviceName: "Bar", version: 1, placedAt: NOON,
    items: [{ localId: randomUUID(), productId: "p1", name: "Suya", quantity: 1 }],
  };
  await exchangeKitchen(db, async () => ({ orders: [{ ...theirs, ticket: null }] }));
  const [ticket] = await kitchen(db);
  expect(ticket).toMatchObject({ order: { deviceName: "Bar" }, items: [{ category: "Grill" }] });
  await togglePlated(db, ticket, ticket.items[0]);
  expect((await kitchen(db))[0].items[0].isReady).toBe(true);

  await saveRegistration(db, {
    id: "d9", name: "Counter", number: 1, lastOrderNumber: 0, restaurant: { id: "r2", name: "Other" },
  });
  expect(await kitchen(db)).toEqual([]);
  expect(await db.kitchenTickets.count()).toBe(0);
});

test("the report counts paid orders on their day and lists the rest as waiting", async () => {
  const db = await newTerminal();
  await sell(db, NOON - 2 * HOUR, {}, true);
  await sell(db, NOON - HOUR, { type: "Delivery", lines: [line("p1", 1), line("p2", 1)] }, true);
  await sell(db, NOON - HOUR);
  await sell(db, NOON - 26 * HOUR, { lines: [line("p1", 1)] }, true);
  await sell(db, NOON - 23 * HOUR, {}, true); // yesterday, but later than now

  const today = await readLocalReport(db, rangeOf(1, NOON));
  expect(today).toMatchObject({
    salesMinor: 400_000, orderCount: 2, previousSalesMinor: 100_000, previousOrderCount: 1,
    waitingMinor: 200_000, waitingCount: 1, cashMinor: 400_000, electronicMinor: 0, averagePrepMs: null,
    categories: [{ name: "Grill", amountMinor: 300_000 }, { name: "Other", amountMinor: 100_000 }],
  });
  expect(today!.topItems[0]).toMatchObject({ name: "Suya", quantity: 3 });
  expect(today!.points).toHaveLength(12);
  expect(today!.points[10]).toMatchObject({ amountMinor: 200_000, orderCount: 1 });

  const week = await readLocalReport(db, rangeOf(7, NOON));
  expect(week).toMatchObject({ orderCount: 4, salesMinor: 700_000 });
  expect(week!.points).toHaveLength(7);
});

test("a card payment nobody confirmed is never counted as a sale", async () => {
  const db = await newTerminal();
  await db.session.put({ id: "current", staffId: "s1", startedAt: NOON, lastActiveAt: NOON });
  await saveTicket(
    db,
    {
      localId: randomUUID(), baseVersion: null, type: "Quick Sales", tableId: null, tableName: null,
      customerName: "", customerPhone: "", catalogRevision: 1,
      pricing: { taxRateBps: 0, pricesIncludeTax: false }, discountBps: 0, lines: [line("p1", 1)],
    },
    { method: "CARD", tenderedMinor: 0 },
    NOON,
  );
  expect(await readLocalReport(db, rangeOf(1, NOON + 1))).toMatchObject({
    salesMinor: 0, orderCount: 0, electronicMinor: 0, waitingMinor: 100_000,
  });
});
