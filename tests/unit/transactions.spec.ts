import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import Dexie from "dexie";
import { saveRegistration } from "@/lib/catalog/store";
import { PosDatabase } from "@/lib/db/pos-db";
import { type Tender, saveTicket } from "@/lib/orders/store";
import { readLocalReport } from "@/lib/reports/local";
import { checkDates, describeRange, rangeOf } from "@/lib/reports/period";
import {
  readLocalTransactions,
  type TransactionFilter,
} from "@/lib/transactions/transactions";

const DAY = 24 * 60 * 60_000;
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();
const NOW = at(24, 15);
const ALL: TransactionFilter = { method: null, outcome: null, search: "" };

async function newTerminal() {
  const db = new PosDatabase(randomUUID());
  await saveRegistration(db, {
    id: "d1", name: "Counter", number: 1, lastOrderNumber: 0,
    restaurant: { id: "r1", name: "HalalBite" },
  });
  await db.staff.bulkPut([
    { id: "s1", name: "Amina", role: "CASHIER", pinHash: "x", revision: 1 },
    { id: "s2", name: "Bello", role: "CASHIER", pinHash: "x", revision: 1 },
  ]);
  await db.settings.put({
    id: "current", currency: "NGN", taxRateBps: 1000, pricesIncludeTax: false, maxDiscountBps: 5000,
    negativeStockPolicy: "ALLOW", receiptAddress: "", receiptPhone: "", receiptFooter: "", revision: 1,
  });
  await db.categories.put({ id: "c1", name: "Grill", sortOrder: 1, revision: 1 });
  await db.products.put({
    id: "p1", categoryId: "c1", name: "Suya", priceMinor: 100_000, imageUrl: null, isAvailable: true, revision: 1,
  });
  return db;
}

async function sell(
  db: PosDatabase,
  now: number,
  payment: Tender | null,
  { staffId = "s1", customerName = "", discountBps = 0, pricesIncludeTax = false } = {},
) {
  await db.session.put({ id: "current", staffId, startedAt: now, lastActiveAt: now });
  const { order } = await saveTicket(
    db,
    {
      localId: randomUUID(), baseVersion: null, type: "Take Away", tableId: null, tableName: null,
      customerName, customerPhone: "", catalogRevision: 1,
      pricing: { taxRateBps: 1000, pricesIncludeTax }, discountBps,
      lines: [{ productId: "p1", name: "Suya", unitPriceMinor: 100_000, quantity: 1 }],
    },
    payment,
    now,
  );
  return order;
}

const CASH: Tender = { method: "CASH", tenderedMinor: 500_000 };

test("periods are whole days that never go past now", () => {
  expect(rangeOf(1, NOW)).toEqual({ from: at(24, 0), to: NOW, days: 1 });
  expect(rangeOf(7, NOW)).toEqual({ from: at(18, 0), to: NOW, days: 7 });
  expect(rangeOf("yesterday", NOW)).toEqual({ from: at(23, 0), to: at(24, 0), days: 1 });
  expect(rangeOf("month", NOW)).toEqual({ from: at(1, 0), to: NOW, days: 24 });
  expect(rangeOf("2026-12-03/2026-12-05", NOW)).toEqual({ from: at(3, 0), to: at(6, 0), days: 3 });
  expect(rangeOf("2026-12-20/2026-12-24", NOW)).toEqual({ from: at(20, 0), to: NOW, days: 5 });
  const midnight = rangeOf(1, at(24, 0));
  expect(midnight.to).toBeGreaterThan(midnight.from);
  expect(describeRange(rangeOf("yesterday", NOW))).toBe("23 Dec 2026");
  expect(describeRange(rangeOf(7, NOW))).toBe("18 Dec 2026 - 24 Dec 2026");
});

test("dates that cannot be shown are refused", () => {
  expect(checkDates("2026-12-01", "2026-12-24", NOW)).toBeNull();
  expect(checkDates("2026-11-24", "2026-12-24", NOW)).toBeNull();
  expect(checkDates("2026-11-23", "2026-12-24", NOW)).toContain("31 days");
  expect(checkDates("2026-12-24", "2026-12-01", NOW)).toContain("before");
  expect(checkDates("2026-12-24", "2026-12-25", NOW)).toContain("future");
  expect(checkDates("", "2026-12-24", NOW)).toContain("both");
});

test("payments are listed by when they were made, and only confirmed ones count as paid", async () => {
  const db = await newTerminal();
  await sell(db, at(23, 23, 59), CASH);
  await sell(db, at(24, 0), CASH, { customerName: "Bola (VIP)" });
  await sell(db, at(24, 9), { method: "TRANSFER", tenderedMinor: 0 }, { staffId: "s2" });
  const failed = await sell(db, at(24, 10), { method: "CARD", tenderedMinor: 0 });
  await db.payments.where({ orderId: failed.localId }).modify({ status: "FAILED", syncStatus: "SYNCED" });
  await sell(db, at(24, 11), null);

  const list = (await readLocalTransactions(db, rangeOf(1, NOW), ALL, 50))!;
  expect(list.payments.map((p) => [p.order.number, p.outcome, p.isUnsent])).toEqual([
    ["1-4", "FAILED", false], ["1-3", "WAITING", true], ["1-2", "PAID", true],
  ]);
  expect(list.payments[2]).toMatchObject({
    amountMinor: 110_000, tenderedMinor: 500_000, changeMinor: 390_000, deviceName: "Counter",
    order: { items: [{ name: "Suya", quantity: 1 }], taxMinor: 10_000 },
  });
  expect(list.totals).toEqual({
    PAID: { amountMinor: 110_000, count: 1 },
    WAITING: { amountMinor: 110_000, count: 1 },
    FAILED: { amountMinor: 110_000, count: 1 },
  });
});

test("payments can be searched, filtered and shown in parts", async () => {
  const db = await newTerminal();
  await sell(db, at(24, 8), CASH, { customerName: "Bola (VIP)" });
  await sell(db, at(24, 9), { method: "TRANSFER", tenderedMinor: 0 }, { staffId: "s2" });
  const find = async (filter: Partial<TransactionFilter>, limit = 50) =>
    (await readLocalTransactions(db, rangeOf(1, NOW), { ...ALL, ...filter }, limit))!;
  const numbers = async (filter: Partial<TransactionFilter>) =>
    (await find(filter)).payments.map((p) => p.order.number);
  expect(await numbers({ search: " #1-2 " })).toEqual(["1-2"]);
  expect(await numbers({ search: "bola (v" })).toEqual(["1-1"]);
  expect(await numbers({ search: "BELLO" })).toEqual(["1-2"]);
  expect(await numbers({ search: ".*" })).toEqual([]);
  expect(await numbers({ method: "CASH" })).toEqual(["1-1"]);
  expect(await numbers({ outcome: "WAITING" })).toEqual(["1-2"]);
  expect((await find({ outcome: "WAITING" })).totals.PAID.count).toBe(1);
  expect(await find({}, 1)).toMatchObject({ hasMore: true, payments: { length: 1 } });
  expect((await find({}, 2)).hasMore).toBe(false);
});

test("the sales report adds up to the kobo", async () => {
  const db = await newTerminal();
  await sell(db, at(24, 8), CASH, { discountBps: 1000 }); // 1000 - 100 + 90 = 990.00
  await sell(db, at(24, 9), CASH, { staffId: "s2", pricesIncludeTax: true }); // 1000.00, 90.91 tax inside
  await sell(db, at(24, 9), { method: "TRANSFER", tenderedMinor: 0 });
  const report = (await readLocalReport(db, rangeOf(1, NOW)))!;
  expect(report).toMatchObject({
    salesMinor: 199_000, subtotalMinor: 200_000, discountMinor: 10_000, taxMinor: 9_000 + 9_091,
    orderCount: 2, waitingCount: 1, waitingMinor: 110_000,
    methods: [{ method: "CASH", amountMinor: 199_000, orderCount: 2 }],
    cashiers: [
      { name: "Bello", amountMinor: 100_000, orderCount: 1 },
      { name: "Amina", amountMinor: 99_000, orderCount: 1 },
    ],
    terminals: [{ name: "Counter", amountMinor: 199_000, orderCount: 2 }],
    items: [{ name: "Suya", quantity: 2, amountMinor: 200_000 }],
  });
  for (const rows of [report.methods, report.salesByType, report.cashiers, report.terminals, report.points]) {
    expect(rows.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(report.salesMinor);
  }
});

test("yesterday's report has the whole day", async () => {
  const db = await newTerminal();
  await sell(db, at(23, 0), CASH);
  await sell(db, at(23, 23, 59), CASH);
  await sell(db, at(24, 0), CASH);
  const report = (await readLocalReport(db, rangeOf("yesterday", NOW)))!;
  expect(report.orderCount).toBe(2);
  expect(report.points).toHaveLength(24);
  expect(report.points[23].orderCount).toBe(1);
});

test("payments made before this update are found", async () => {
  const name = randomUUID();
  const old = new Dexie(name);
  old.version(6).stores({ terminal: "id", orders: "localId", orderItems: "localId, orderId", payments: "localId, orderId, syncStatus" });
  await old.table("terminal").put({ id: "current", deviceName: "Old" });
  await old.table("orders").put({ localId: "o1", number: "1-1", customerName: "", createdAt: NOW - DAY });
  await old.table("payments").put({
    localId: "p1", orderId: "o1", method: "CASH", status: "CONFIRMED", amountMinor: 5, cashierName: "Amina",
    syncStatus: "SYNCED", createdAt: NOW - 1000,
  });
  old.close();
  const list = await readLocalTransactions(new PosDatabase(name), rangeOf(1, NOW), ALL, 50);
  expect(list?.payments.map((p) => p.id)).toEqual(["p1"]);
});
