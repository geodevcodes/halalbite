import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { CatalogChanges } from "@/lib/catalog/api";
import { applyCatalogChanges, saveRegistration } from "@/lib/catalog/store";
import { isStorageLow } from "@/lib/connection/storage";
import { type LocalPayment, PosDatabase } from "@/lib/db/pos-db";
import { readReceipt, readUnprinted, setPrintStatus, startPrintJob } from "@/lib/receipts/store";
import { saveTicket, type Ticket } from "@/lib/orders/store";

const NOW = 1_800_000_000_000;

async function newTerminal() {
  const db = new PosDatabase(randomUUID());
  await saveRegistration(db, {
    id: "d1", name: "Counter", number: 1, lastOrderNumber: 0,
    restaurant: { id: "r1", name: "Mama Put" },
  });
  await db.staff.put({ id: "s1", name: "Amina", role: "CASHIER", pinHash: "", revision: 1 });
  await db.settings.put({
    id: "current", currency: "NGN", taxRateBps: 750, pricesIncludeTax: false, maxDiscountBps: 2000,
    negativeStockPolicy: "WARN", receiptAddress: "1 Marina, Lagos", receiptPhone: "0800", receiptFooter: "Come again", revision: 1,
  });
  await db.session.put({ id: "current", staffId: "s1", startedAt: NOW, lastActiveAt: NOW });
  return db;
}

/** Two portions at 1,500.00 with 10% off and 7.5% tax: 2,902.50. */
const ticket = (tableId: string | null): Ticket => ({
  localId: randomUUID(), baseVersion: null, type: "Dine In", tableId, tableName: tableId && "T 1",
  customerName: "Bisi", customerPhone: "", catalogRevision: 1,
  pricing: { taxRateBps: 750, pricesIncludeTax: false }, discountBps: 1000,
  lines: [{ productId: "p1", name: "Suya", unitPriceMinor: 150_000, quantity: 2 }],
});

async function sell(db: PosDatabase, payment: Parameters<typeof saveTicket>[2]) {
  // A table has one unpaid order at a time.
  const isFirst = (await db.orders.count()) === 0;
  return (await saveTicket(db, ticket(isFirst ? "t1" : null), payment, NOW)).order;
}

const settled = (localId: string, status: "CONFIRMED" | "FAILED", extra: Partial<CatalogChanges> = {}): CatalogChanges => ({
  device: { id: "d1", name: "Counter", number: 1, lastOrderNumber: 1 },
  restaurant: { id: "r1", name: "Mama Put" },
  since: 0, revision: 5, isFullSnapshot: false, hasMore: false, categories: [], products: [], tables: [], settings: null,
  inventoryLevels: [], staff: [], openTables: [],
  settledPayments: [{ localId, status, reference: status === "CONFIRMED" ? "SLIP-1" : null }],
  resolvedOperationIds: [],
  ...extra,
});

test("a cash receipt has everything on it, from local data only", async () => {
  const db = await newTerminal();
  const order = await sell(db, { method: "CASH", tenderedMinor: 300_000 });
  expect(await readReceipt(db, order.localId, "RECEIPT")).toMatchObject({
    title: "Receipt", restaurantName: "Mama Put", address: "1 Marina, Lagos", phone: "0800", footer: "Come again",
    orderNumber: "1-1", tableName: "T 1", cashierName: "Amina", date: new Date(NOW).toLocaleString(), copy: 1,
    items: [{ name: "Suya", quantity: 2, unitPrice: "₦1,500.00", total: "₦3,000.00" }],
    totals: [["Subtotal", "₦3,000.00"], ["Discount (10%)", "-₦300.00"], ["Tax (7.5%)", "₦202.50"]],
    total: "₦2,902.50",
    payment: [["Payment", "Cash"], ["Received", "₦3,000.00"], ["Change", "₦97.50"], ["Status", "PAID"]],
  });
});

test("paper never says that an unconfirmed payment was received", async () => {
  const db = await newTerminal();
  const card = await sell(db, { method: "CARD", tenderedMinor: 290_250 });
  const receipt = await readReceipt(db, card.localId, "RECEIPT");
  expect(receipt).toMatchObject({ title: "Bill - not a receipt" });
  expect(receipt?.payment.at(-1)).toEqual(["Status", "NOT CONFIRMED"]);
  const unpaid = await sell(db, null);
  expect((await readReceipt(db, unpaid.localId, "RECEIPT"))?.payment).toEqual([["Status", "NOT PAID"]]);
});

test("printing is tracked on its own and never changes the order or payment", async () => {
  const db = await newTerminal();
  const order = await sell(db, { method: "CASH", tenderedMinor: 300_000 });
  const before = [await db.orders.toArray(), await db.payments.toArray(), await db.syncQueue.toArray()];
  const first = await startPrintJob(db, order.localId, "RECEIPT", NOW);
  await setPrintStatus(db, first!.jobId, "FAILED", NOW);
  expect(await readUnprinted(db, NOW)).toMatchObject([{ orderNumber: "1-1", kind: "RECEIPT", status: "FAILED" }]);
  const second = await startPrintJob(db, order.localId, "RECEIPT", NOW + 1);
  expect(second?.receipt.copy).toBe(1); // the first never came out
  await setPrintStatus(db, second!.jobId, "SENT", NOW + 1);
  expect(await readUnprinted(db, NOW)).toEqual([]);
  expect((await startPrintJob(db, order.localId, "RECEIPT", NOW + 2))?.receipt.copy).toBe(2);
  expect([await db.orders.toArray(), await db.payments.toArray(), await db.syncQueue.toArray()]).toEqual(before);
});

test("printing cut off by a crash is offered again, an open dialog is not", async () => {
  const db = await newTerminal();
  const order = await sell(db, null);
  await startPrintJob(db, order.localId, "KITCHEN", NOW);
  expect(await readUnprinted(db, NOW + 1_000)).toEqual([]);
  expect(await readUnprinted(db, NOW + 61_000)).toMatchObject([{ kind: "KITCHEN", status: "PRINTING" }]);
});

test("a manager's decision reaches the order it belongs to", async () => {
  const db = await newTerminal();
  const orders = [];
  for (const [index, status] of (["CONFIRMED", "FAILED"] as const).entries()) {
    const order = await sell(db, { method: "CARD", tenderedMinor: 290_250 });
    const [payment] = await db.payments.where({ orderId: order.localId }).toArray();
    await applyCatalogChanges(db, settled(payment.localId, status, { since: index * 5, revision: 5 + index * 5 }), NOW);
    orders.push([(await db.orders.get(order.localId))?.status, (await db.payments.get(payment.localId))?.status]);
  }
  expect(orders).toEqual([["PAID", "CONFIRMED"], ["OPEN", "FAILED"]]);
  const [paid] = await db.orders.where({ status: "PAID" }).toArray();
  expect((await readReceipt(db, paid.localId, "RECEIPT"))?.payment).toContainEqual(["Reference", "SLIP-1"]);
});

test("a manager's decision does not undo what the cashier recorded since", async () => {
  const db = await newTerminal();
  const order = await sell(db, { method: "CARD", tenderedMinor: 290_250 });
  const [payment] = (await db.payments.toArray()) as LocalPayment[];
  await db.payments.update(payment.localId, { status: "FAILED" });
  await db.orders.update(order.localId, { status: "OPEN" });
  await applyCatalogChanges(db, settled(payment.localId, "CONFIRMED"), NOW);
  expect((await db.payments.get(payment.localId))?.status).toBe("FAILED");
});

test("a sale a manager checked is no longer shown as flagged; others stay", async () => {
  const db = await newTerminal();
  await sell(db, null);
  await sell(db, null);
  await db.syncQueue.toCollection().modify({ status: "REQUIRES_RECONCILIATION" });
  const [checked] = await db.syncQueue.toArray();
  await applyCatalogChanges(db, settled("none", "FAILED", { resolvedOperationIds: [checked.operationId] }), NOW);
  expect((await db.syncQueue.toArray()).map((o) => o.status)).toEqual(["SYNCED", "REQUIRES_RECONCILIATION"]);
});

test("storage warnings come before the disk is full", () => {
  expect(isStorageLow({ usage: 5_000_000, quota: 10_000_000_000 })).toBe(false);
  expect(isStorageLow({ usage: 5_000_000, quota: 60_000_000 })).toBe(true);
  expect(isStorageLow({ usage: 900_000_000, quota: 1_100_000_000 })).toBe(true);
  expect(isStorageLow({})).toBe(false); // unknown
});
