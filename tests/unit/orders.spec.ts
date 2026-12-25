import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import Dexie from "dexie";
import { expect, test } from "@playwright/test";
import { saveRegistration, UnsentOrdersError } from "@/lib/catalog/store";
import { PosDatabase } from "@/lib/db/pos-db";
import { markPaymentFailed, markPaymentReceived, saveTicket, type Ticket } from "@/lib/orders/store";
import { calculateTotals } from "@/lib/orders/totals";
import { derivePinHash } from "@/lib/session/pin";
import {
  checkOwnPin,
  IDLE_LIMIT_MS,
  keepSessionActive,
  readCashier,
  SHIFT_LIMIT_MS,
  signInWithPin,
} from "@/lib/session/session";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const device = {
  id: "d1",
  name: "Counter",
  number: 2,
  lastOrderNumber: 0,
  restaurant: { id: "r1", name: "HalalBite" },
};

/** Waits for a Dexie promise, which expect() does not recognise by itself. */
const settle = async <T>(work: () => PromiseLike<T>) => await work();

async function newTerminal(maxDiscountBps = 1000) {
  const db = new PosDatabase(randomUUID());
  await saveRegistration(db, device);
  await db.staff.put({
    id: "s1",
    name: "Amina",
    role: "CASHIER",
    pinHash: await derivePinHash("4821", "r1"),
    revision: 1,
  });
  await db.settings.put({
    id: "current",
    currency: "NGN",
    taxRateBps: 750,
    pricesIncludeTax: false,
    maxDiscountBps,
    negativeStockPolicy: "WARN",
    receiptAddress: "",
    receiptPhone: "",
    receiptFooter: "",
    revision: 1,
  });
  await db.session.put({ id: "current", staffId: "s1", startedAt: NOW, lastActiveAt: NOW });
  return db;
}

const ticket = (overrides: Partial<Ticket> = {}): Ticket => ({
  localId: randomUUID(),
  baseVersion: null,
  type: "Quick Sales",
  tableId: null,
  tableName: null,
  customerName: "",
  customerPhone: "",
  catalogRevision: 1,
  pricing: { taxRateBps: 750, pricesIncludeTax: false },
  discountBps: 0,
  lines: [{ productId: "p1", name: "Suya", unitPriceMinor: 100_000, quantity: 2 }],
  ...overrides,
});

const cash = (tenderedMinor: number) => ({ method: "CASH", tenderedMinor }) as const;

const countAll = async (db: PosDatabase) => ({
  orders: await db.orders.count(),
  items: await db.orderItems.count(),
  payments: await db.payments.count(),
  operations: await db.syncQueue.count(),
  lastOrderNumber: (await db.terminal.get("current"))?.lastOrderNumber,
});

test.describe("totals", () => {
  const lines = [{ unitPriceMinor: 33_333, quantity: 3 }];

  test("takes the discount off before adding tax", () => {
    expect(calculateTotals(lines, { taxRateBps: 750, pricesIncludeTax: false }, 1000)).toEqual({
      subtotalMinor: 99_999,
      discountMinor: 10_000,
      taxMinor: 6_750,
      totalMinor: 96_749,
    });
  });

  test("finds the tax inside tax-inclusive prices", () => {
    expect(
      calculateTotals([{ unitPriceMinor: 107_500, quantity: 1 }], { taxRateBps: 750, pricesIncludeTax: true }),
    ).toEqual({ subtotalMinor: 107_500, discountMinor: 0, taxMinor: 7_500, totalMinor: 107_500 });
  });
});

test.describe("saving orders", () => {
  test("a cash sale is stored with items, payment and operations", async () => {
    const db = await newTerminal();
    const { order, payment } = await saveTicket(db, ticket(), cash(300_000), NOW);
    expect(order).toMatchObject({
      number: "2-1", status: "PAID", totalMinor: 215_000, taxMinor: 15_000,
      cashierId: "s1", deviceId: "d1", restaurantId: "r1", syncStatus: "PENDING", createdAt: NOW,
    });
    expect(payment).toMatchObject({
      status: "CONFIRMED", amountMinor: 215_000, tenderedMinor: 300_000, changeMinor: 85_000, cashierId: "s1",
    });
    const operations = await db.syncQueue.orderBy("sequence").toArray();
    expect(operations.map((o) => o.type)).toEqual(["ORDER_SAVED", "PAYMENT_SAVED"]);
    expect(new Set(operations.map((o) => o.operationId)).size).toBe(2);
  });

  // The order of these is every table a sale writes to.
  for (const table of ["orders", "orderItems", "payments", "syncQueue"] as const) {
    test(`nothing is stored when writing ${table} fails`, async () => {
      const db = await newTerminal();
      let calls = 0;
      db[table].hook("creating", () => {
        calls++;
        throw new Error("Disk full");
      });
      await expect(settle(() => saveTicket(db, ticket(), cash(215_000), NOW))).rejects.toThrow();
      expect(calls).toBeGreaterThan(0);
      expect(await countAll(db)).toEqual({ orders: 0, items: 0, payments: 0, operations: 0, lastOrderNumber: 0 });
    });
  }

  test("saving the same ticket twice makes one order", async () => {
    const db = await newTerminal();
    const same = ticket();
    const results = await Promise.allSettled([
      settle(() => saveTicket(db, same, cash(215_000), NOW)),
      settle(() => saveTicket(db, same, cash(215_000), NOW)),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await countAll(db)).toMatchObject({ orders: 1, payments: 1, operations: 2 });
  });

  test("two windows never give out the same order number", async () => {
    const db = await newTerminal();
    const other = new PosDatabase(db.name);
    const saved = await Promise.all(
      Array.from({ length: 10 }, (_, i) => saveTicket(i % 2 ? db : other, ticket(), null, NOW)),
    );
    expect(new Set(saved.map((s) => s.order.number)).size).toBe(10);
  });

  test("a changed order keeps its number, prices and tax rate", async () => {
    const db = await newTerminal();
    const first = ticket();
    const { order } = await saveTicket(db, first, null, NOW);
    await db.settings.update("current", { taxRateBps: 2000 });
    const more = { ...first.lines[0], quantity: 3 };
    const changed = await saveTicket(
      db,
      { ...first, baseVersion: order.version, pricing: { taxRateBps: 2000, pricesIncludeTax: false }, lines: [more] },
      null,
      NOW + 1,
    );
    expect(changed.order).toMatchObject({ number: "2-1", version: 2, taxRateBps: 750, totalMinor: 322_500 });
    expect(await db.orderItems.count()).toBe(1);
    // The first operation still says what was saved the first time.
    const [before] = await db.syncQueue.orderBy("sequence").toArray();
    expect(before.type === "ORDER_SAVED" && before.payload.items[0].quantity).toBe(2);
  });

  test("a stale window cannot overwrite a changed order", async () => {
    const db = await newTerminal();
    const first = ticket();
    await saveTicket(db, first, null, NOW);
    const change = (quantity: number) =>
      settle(() =>
        saveTicket(db, { ...first, baseVersion: 1, lines: [{ ...first.lines[0], quantity }] }, null, NOW),
      );
    await change(5);
    await expect(change(1)).rejects.toThrow("changed in another window");
    expect((await db.orderItems.toArray())[0].quantity).toBe(5);
  });

  test("a table holds one unpaid order", async () => {
    const db = await newTerminal();
    const forTable = () => ticket({ type: "Dine In", tableId: "t1", tableName: "T 1" });
    const first = forTable();
    await saveTicket(db, first, null, NOW);
    await expect(settle(() => saveTicket(db, forTable(), null, NOW))).rejects.toThrow("T 1 already has order 2-1");
    await saveTicket(db, { ...first, baseVersion: 1 }, cash(215_000), NOW);
    await saveTicket(db, forTable(), null, NOW);
  });

  test("bad input is refused", async () => {
    const db = await newTerminal();
    const line = ticket().lines[0];
    for (const bad of [
      { lines: [] },
      { lines: [{ ...line, quantity: 0 }] },
      { lines: [{ ...line, unitPriceMinor: -1 }] },
      { lines: [{ ...line, unitPriceMinor: 0.5 }] },
      { discountBps: 1001 },
      { discountBps: -1 },
    ]) {
      await expect(settle(() => saveTicket(db, ticket(bad), null, NOW))).rejects.toThrow();
    }
    await expect(settle(() => saveTicket(db, ticket(), cash(214_999), NOW))).rejects.toThrow("less than the total");
    expect(await countAll(db)).toMatchObject({ orders: 0, operations: 0 });
  });
});

test.describe("payments that need confirmation", () => {
  for (const method of ["CARD", "POS_TERMINAL", "TRANSFER"] as const) {
    test(`${method} is paid at once when the cashier saw it arrive`, async () => {
      const db = await newTerminal();
      const { order, payment } = await saveTicket(db, ticket(), { method, tenderedMinor: 0, isReceived: true }, NOW);
      expect(order.status).toBe("PAID");
      expect(payment).toMatchObject({ status: "CONFIRMED", cashierId: "s1", tenderedMinor: 215_000, changeMinor: 0 });
      expect((await db.syncQueue.toArray()).at(-1)).toMatchObject({ payload: { payment: { method, status: "CONFIRMED" } } });
    });

    test(`${method} waits unless the cashier says it arrived`, async () => {
      const db = await newTerminal();
      const same = ticket();
      const { order, payment } = await saveTicket(db, same, { method, tenderedMinor: 0 }, NOW);
      expect(payment?.status).toBe("PENDING");
      expect(order.status).toBe("AWAITING_PAYMENT");
      // No second charge and no change while the first may still succeed.
      await expect(
        settle(() => saveTicket(db, { ...same, baseVersion: 1 }, cash(215_000), NOW)),
      ).rejects.toThrow("not confirmed yet");
    });
  }

  test("the cashier confirms a waiting payment later, once", async () => {
    const db = await newTerminal();
    const same = ticket();
    const { payment } = await saveTicket(db, same, { method: "TRANSFER", tenderedMinor: 0 }, NOW);
    await markPaymentReceived(db, payment!.localId, NOW + 1);
    expect((await db.orders.get(same.localId))?.status).toBe("PAID");
    expect(await db.payments.toArray()).toMatchObject([{ status: "CONFIRMED", syncStatus: "PENDING" }]);
    for (const change of [markPaymentReceived, markPaymentFailed]) {
      await expect(settle(() => change(db, payment!.localId, NOW))).rejects.toThrow("no longer waiting");
    }
    await expect(
      settle(() => saveTicket(db, { ...same, baseVersion: 1 }, cash(215_000), NOW)),
    ).rejects.toThrow("already paid");
  });

  test("a failed card payment stays on record and cash can follow", async () => {
    const db = await newTerminal();
    const same = ticket();
    const { payment } = await saveTicket(db, same, { method: "CARD", tenderedMinor: 0 }, NOW);
    await markPaymentFailed(db, payment!.localId, NOW);
    await expect(settle(() => markPaymentFailed(db, payment!.localId, NOW))).rejects.toThrow("no longer waiting");
    const paid = await saveTicket(db, { ...same, baseVersion: 1 }, cash(215_000), NOW);
    expect(paid.order.status).toBe("PAID");
    expect((await db.payments.toArray()).map((p) => p.status).sort()).toEqual(["CONFIRMED", "FAILED"]);
  });
});

test.describe("cashier sign-in", () => {
  test("derives the same value as the server", async () => {
    // The server tests check the same example.
    expect(await derivePinHash("4821", "r1")).toBe(
      "0863308e0cc3c755163ff80fc1e16f784fbec1a5e366b4280c58d5b67ba58aab",
    );
  });

  test("locks after five wrong PINs, for longer each time", async () => {
    const db = await newTerminal();
    await db.session.clear();
    for (let i = 0; i < 4; i++) {
      expect((await signInWithPin(db, "0000", NOW)).status).toBe("wrong-pin");
    }
    expect(await signInWithPin(db, "0000", NOW)).toEqual({ status: "locked", until: NOW + MINUTE });
    // Even the right PIN has to wait.
    expect((await signInWithPin(db, "4821", NOW + 1)).status).toBe("locked");
    expect(await signInWithPin(db, "0000", NOW + 2 * MINUTE)).toEqual({ status: "locked", until: NOW + 4 * MINUTE });
    expect((await signInWithPin(db, "4821", NOW + 5 * MINUTE)).status).toBe("signed-in");
    expect((await db.terminal.get("current"))?.failedPins).toBe(0);
  });

  test("asking for the own PIN again accepts no one else's, and counts attempts", async () => {
    const db = await newTerminal();
    const [amina] = await db.staff.toArray();
    await db.staff.put({ ...amina, id: "other", name: "Bola", pinHash: await derivePinHash("7730", "r1") });
    const session = await db.session.get("current");
    expect((await checkOwnPin(db, amina.id, "7730", NOW)).status).toBe("wrong-pin");
    expect((await db.terminal.get("current"))?.failedPins).toBe(1);
    expect((await checkOwnPin(db, amina.id, "4821", NOW)).status).toBe("correct");
    expect((await db.terminal.get("current"))?.failedPins).toBe(0);
    expect(await db.session.get("current")).toEqual(session);
    for (let i = 0; i < 5; i++) await checkOwnPin(db, amina.id, "0000", NOW);
    expect((await checkOwnPin(db, amina.id, "4821", NOW)).status).toBe("locked");
    expect((await signInWithPin(db, "4821", NOW)).status).toBe("locked");
  });

  test("ends after a long break, a long shift, or removal", async () => {
    const db = await newTerminal();
    expect((await readCashier(db, NOW + IDLE_LIMIT_MS))?.name).toBe("Amina");
    expect(await readCashier(db, NOW + IDLE_LIMIT_MS + 1)).toBeNull();
    // Activity after the end does not bring the session back.
    await keepSessionActive(db, NOW + IDLE_LIMIT_MS + 1);
    expect(await readCashier(db, NOW + IDLE_LIMIT_MS + 1)).toBeNull();

    await db.session.update("current", { lastActiveAt: NOW + SHIFT_LIMIT_MS });
    expect(await readCashier(db, NOW + SHIFT_LIMIT_MS + 1)).toBeNull();

    await db.staff.clear();
    expect(await readCashier(db, NOW)).toBeNull();
  });

  test("no order can be saved while signed out or disconnected", async () => {
    const db = await newTerminal();
    await db.terminal.update("current", { isRevoked: true });
    await expect(settle(() => saveTicket(db, ticket(), null, NOW))).rejects.toThrow("disconnected");
    await db.terminal.update("current", { isRevoked: false });
    await db.session.clear();
    await expect(settle(() => saveTicket(db, ticket(), null, NOW))).rejects.toThrow("Sign in again");
  });
});

test.describe("keeping sales", () => {
  test("a terminal with unsent sales cannot move to another restaurant", async () => {
    const db = await newTerminal();
    await saveTicket(db, ticket(), cash(215_000), NOW);
    const elsewhere = { ...device, restaurant: { id: "r2", name: "Other" } };
    await expect(settle(() => saveRegistration(db, elsewhere))).rejects.toThrow(UnsentOrdersError);
    expect(await db.orders.count()).toBe(1);

    // Reconnecting to the same restaurant keeps sales and numbering.
    await saveRegistration(db, device);
    expect(await countAll(db)).toMatchObject({ orders: 1, lastOrderNumber: 1 });

    await db.syncQueue.toCollection().modify({ status: "SYNCED" });
    await saveRegistration(db, elsewhere);
    expect(await countAll(db)).toMatchObject({ orders: 0, items: 0, payments: 0 });
  });

  test("a terminal from before orders existed keeps its menu when upgraded", async () => {
    const name = randomUUID();
    const old = new Dexie(name);
    old.version(1).stores({
      categories: "id", products: "id, categoryId", restaurantTables: "id",
      settings: "id", inventoryLevels: "productId", terminal: "id",
    });
    await old.table("products").put({ id: "suya", name: "Suya", priceMinor: 300 });
    await old.table("terminal").put({ id: "current", restaurantId: "r1", catalogRevision: 5 });
    old.close();

    const db = new PosDatabase(name);
    expect((await db.products.get("suya"))?.priceMinor).toBe(300);
    expect(await db.terminal.get("current")).toMatchObject({
      catalogRevision: 5, deviceNumber: null, lastOrderNumber: 0, failedPins: 0, pinLockedUntil: 0,
    });
  });
});
