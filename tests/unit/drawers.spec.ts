import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import Dexie from "dexie";
import { expect, test } from "@playwright/test";
import { saveRegistration } from "@/lib/catalog/store";
import { PosDatabase } from "@/lib/db/pos-db";
import { findOpenDrawer } from "@/lib/drawers/current";
import { readDrawerReport } from "@/lib/drawers/report";
import { closeDrawer, startDrawer } from "@/lib/drawers/store";
import { markPaymentReceived, saveTicket, type Tender } from "@/lib/orders/store";
import { sendWaitingSales } from "@/lib/sync/engine";

const NOW = 1_800_000_000_000;
const PRICE = 100_000;

/** Waits for a Dexie promise, which expect() does not recognise by itself. */
const settle = async <T>(work: () => PromiseLike<T>) => await work();

async function newTerminal() {
  const db = new PosDatabase(randomUUID());
  await saveRegistration(db, {
    id: "d1", name: "Counter", number: 2, lastOrderNumber: 0,
    restaurant: { id: "r1", name: "HalalBite" },
  });
  await db.staff.bulkPut([
    { id: "amina", name: "Amina", role: "CASHIER", pinHash: "a", revision: 1 },
    { id: "bola", name: "Bola", role: "CASHIER", pinHash: "b", revision: 1 },
    { id: "musa", name: "Musa", role: "MANAGER", pinHash: "c", revision: 1 },
  ]);
  await db.settings.put({
    id: "current", currency: "NGN", taxRateBps: 0, pricesIncludeTax: false, maxDiscountBps: 0,
    negativeStockPolicy: "WARN", receiptAddress: "", receiptPhone: "", receiptFooter: "", revision: 1,
  });
  await switchTo(db, "amina");
  return db;
}

const switchTo = (db: PosDatabase, staffId: string) =>
  db.session.put({ id: "current", staffId, startedAt: NOW, lastActiveAt: NOW });

const CASH: Tender = { method: "CASH", tenderedMinor: 5 * PRICE };
const CARD: Tender = { method: "CARD", tenderedMinor: 0, isReceived: true };

const sell = (db: PosDatabase, tender: Tender | null = CASH, quantity = 1) =>
  saveTicket(
    db,
    {
      localId: randomUUID(), baseVersion: null, type: "Quick Sales", tableId: null, tableName: null,
      customerName: "", customerPhone: "", catalogRevision: 1,
      pricing: { taxRateBps: 0, pricesIncludeTax: false }, discountBps: 0,
      lines: [{ productId: "p1", name: "Suya", unitPriceMinor: PRICE, quantity }],
    },
    tender,
    NOW,
  );

const count = (countedMinor: number, openingMinor = 0) => ({ countedMinor, openingMinor, note: " tea " });

test("a sale opens the cashier's drawer by itself, and later ones use it", async () => {
  const db = await newTerminal();
  await sell(db, null);
  expect(await db.drawers.count()).toBe(0); // nothing was paid
  const { payment: first } = await sell(db);
  const { payment: second } = await sell(db, CARD);
  await switchTo(db, "bola");
  const { payment: other } = await sell(db);
  expect(second!.drawerId).toBe(first!.drawerId);
  expect(other!.drawerId).not.toBe(first!.drawerId);
  expect(await db.drawers.count()).toBe(2);
  // The payment tells the server; nothing else is sent.
  expect((await db.syncQueue.toArray()).filter((o) => o.type === "DRAWER_SAVED")).toEqual([]);
});

test("the count is compared with the start and the cash sales only", async () => {
  const db = await newTerminal();
  await startDrawer(db, 50_000, NOW);
  await sell(db, CASH, 2);
  await sell(db, CARD);
  await sell(db, { method: "TRANSFER", tenderedMinor: 0 });
  const drawer = (await findOpenDrawer(db, "amina"))!;
  const before = await readDrawerReport(db, [drawer], NOW);
  expect(before).toMatchObject({
    salesMinor: 3 * PRICE, orderCount: 2, openingMinor: 50_000, expectedMinor: 250_000,
    waitingCount: 1, waitingMinor: PRICE, countedDrawers: 0,
    methods: [{ method: "CASH", amountMinor: 200_000 }, { method: "CARD", amountMinor: 100_000 }],
  });
  // The start that was entered stays, whatever the count says about it.
  const closed = await closeDrawer(db, drawer.localId, count(240_000, 999), NOW);
  expect(closed).toMatchObject({
    status: "CLOSED", openingMinor: 50_000, version: 2,
    closed: { countedMinor: 240_000, expectedMinor: 250_000, countedByName: "Amina", note: "tea" },
  });
  expect((await readDrawerReport(db, [closed], NOW)).differenceMinor).toBe(-10_000);
  const queued = (await db.syncQueue.orderBy("sequence").toArray()).filter((o) => o.type === "DRAWER_SAVED");
  expect(queued.map((o) => o.orderId)).toEqual([drawer.localId, drawer.localId]);
  expect(queued[1].payload).toEqual({ drawer: closed });
});

test("a counted drawer stays as it is, and the next sale opens a new one", async () => {
  const db = await newTerminal();
  const { payment } = await sell(db);
  await closeDrawer(db, payment!.drawerId!, count(PRICE), NOW);
  await expect(settle(() => closeDrawer(db, payment!.drawerId!, count(1), NOW))).rejects.toThrow("already counted");
  const { payment: next } = await sell(db);
  expect(next!.drawerId).not.toBe(payment!.drawerId);
  expect((await db.drawers.get(payment!.drawerId!))?.closed?.countedMinor).toBe(PRICE);
});

test("only the cashier or a manager can count a drawer, and nothing changes otherwise", async () => {
  const db = await newTerminal();
  const { payment } = await sell(db);
  const id = payment!.drawerId!;
  const operations = await db.syncQueue.count();
  await switchTo(db, "bola");
  await expect(settle(() => closeDrawer(db, id, count(PRICE), NOW))).rejects.toThrow("Only a manager");
  await switchTo(db, "musa");
  for (const amount of [-1, 0.5, NaN]) {
    await expect(settle(() => closeDrawer(db, id, count(amount), NOW))).rejects.toThrow("Enter an amount");
  }
  await db.session.clear();
  await expect(settle(() => closeDrawer(db, id, count(PRICE), NOW))).rejects.toThrow("Sign in again");
  expect(await db.syncQueue.count()).toBe(operations);
  expect((await db.drawers.get(id))?.status).toBe("OPEN");
  await switchTo(db, "musa");
  expect((await closeDrawer(db, id, count(PRICE), NOW)).closed?.countedByName).toBe("Musa");
});

test("a payment belongs to the drawer of whoever confirms it", async () => {
  const db = await newTerminal();
  const { payment } = await sell(db, { method: "TRANSFER", tenderedMinor: 0 });
  await switchTo(db, "bola");
  await markPaymentReceived(db, payment!.localId, NOW);
  const bola = (await findOpenDrawer(db, "bola"))!;
  expect((await db.payments.get(payment!.localId))?.drawerId).toBe(bola.localId);
  expect((await readDrawerReport(db, [bola], NOW)).salesMinor).toBe(PRICE);
});

test("a count is sent after its sales, and stays in the queue until accepted", async () => {
  const db = await newTerminal();
  const { payment } = await sell(db);
  await closeDrawer(db, payment!.drawerId!, count(PRICE), NOW);
  expect(await sendWaitingSales(db, async () => { throw new TypeError("offline"); }, () => NOW)).toBe("offline");
  const sent: string[] = [];
  const accept = async (operations: { operationId: string; type: string }[]) => {
    sent.push(...operations.map((o) => o.type));
    return operations.map(({ operationId }) => ({
      operationId, status: "SYNCED" as const, serverId: "x", message: null, issues: [], inventoryLevels: [],
    }));
  };
  expect(await sendWaitingSales(db, accept, () => NOW + 60_000)).toBe("synced");
  expect(sent).toEqual(["ORDER_SAVED", "PAYMENT_SAVED", "DRAWER_SAVED"]);
});

test("sales from before this update are kept, and belong to no drawer", async () => {
  const name = randomUUID();
  const old = new Dexie(name);
  old.version(7).stores({ terminal: "id", payments: "localId, orderId, syncStatus, createdAt" });
  await old.table("payments").put({ localId: "p1", orderId: "o1", amountMinor: 5, createdAt: NOW });
  old.close();
  const db = new PosDatabase(name);
  expect(await db.payments.count()).toBe(1);
  expect(await db.drawers.count()).toBe(0);
});
