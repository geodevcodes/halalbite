import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ApiError } from "@/lib/catalog/api";
import { saveRegistration } from "@/lib/catalog/store";
import { PosDatabase, type LocalOperation } from "@/lib/db/pos-db";
import { markPaymentFailed, saveTicket, type Ticket } from "@/lib/orders/store";
import type { OperationResult, SendOperations } from "@/lib/sync/api";
import { backoff, retryFailedSales, sendWaitingSales } from "@/lib/sync/engine";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

const settle = async <T>(work: () => PromiseLike<T>) => await work();

async function newTerminal() {
  const db = new PosDatabase(randomUUID());
  await saveRegistration(db, {
    id: "d1", name: "Counter", number: 1, lastOrderNumber: 0,
    restaurant: { id: "r1", name: "HalalBite" },
  });
  await db.staff.put({ id: "s1", name: "Amina", role: "CASHIER", pinHash: "", revision: 1 });
  await db.settings.put({
    id: "current", currency: "NGN", taxRateBps: 0, pricesIncludeTax: false, maxDiscountBps: 0,
    negativeStockPolicy: "WARN", receiptAddress: "", receiptPhone: "", receiptFooter: "", revision: 1,
  });
  await db.session.put({ id: "current", staffId: "s1", startedAt: NOW, lastActiveAt: NOW });
  return db;
}

const ticket = (overrides: Partial<Ticket> = {}): Ticket => ({
  localId: randomUUID(), baseVersion: null, type: "Quick Sales", tableId: null, tableName: null,
  customerName: "", customerPhone: "", catalogRevision: 1,
  pricing: { taxRateBps: 0, pricesIncludeTax: false }, discountBps: 0,
  lines: [{ productId: "p1", name: "Suya", unitPriceMinor: 100_000, quantity: 1 }],
  ...overrides,
});
const CASH = { method: "CASH", tenderedMinor: 100_000 } as const;
const CARD = { method: "CARD", tenderedMinor: 0 } as const;

/** Accepts everything once, like the real server, and remembers what it got. */
class FakeServer {
  received: string[] = [];
  accepted = new Map<string, OperationResult>();
  answer = (operation: LocalOperation): Partial<OperationResult> => ({
    status: "SYNCED",
    serverId: `server-${operation.type}-${operation.orderId}`,
  });
  send: SendOperations = async (operations) =>
    operations.map((operation) => {
      this.received.push(operation.operationId);
      const known = this.accepted.get(operation.operationId);
      if (known) return known;
      const result: OperationResult = {
        operationId: operation.operationId, status: "RETRY", serverId: null, message: null, issues: [], inventoryLevels: [],
        ...this.answer(operation),
      };
      if (result.status === "SYNCED") this.accepted.set(operation.operationId, result);
      return result;
    });
}

const queueStatuses = async (db: PosDatabase) =>
  (await db.syncQueue.orderBy("sequence").toArray()).map((o) => o.status);

test("sends sales in order and records the server's IDs", async () => {
  const db = await newTerminal();
  const server = new FakeServer();
  for (let i = 0; i < 20; i++) await saveTicket(db, ticket(), CASH, NOW);
  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("synced");
  const queue = await db.syncQueue.orderBy("sequence").toArray();
  expect(server.received).toEqual(queue.map((o) => o.operationId));
  expect(server.received).toHaveLength(40);
  expect(new Set(queue.map((o) => o.status))).toEqual(new Set(["SYNCED"]));
  const orders = await db.orders.toArray();
  expect(orders.every((o) => o.syncStatus === "SYNCED" && o.serverId)).toBe(true);
  expect((await db.payments.toArray()).every((p) => p.syncStatus === "SYNCED" && p.serverId)).toBe(true);
  expect((await db.terminal.get("current"))?.lastSalesSyncAt).toBe(NOW);
  // Nothing is sent twice.
  await sendWaitingSales(db, server.send, () => NOW);
  expect(server.received).toHaveLength(40);
});

test("a lost answer leads to the same operation being sent again", async () => {
  const db = await newTerminal();
  const server = new FakeServer();
  await saveTicket(db, ticket(), CASH, NOW);
  const loseAnswer: SendOperations = async (operations) => {
    await server.send(operations);
    throw new TypeError("Failed to fetch");
  };
  expect(await sendWaitingSales(db, loseAnswer, () => NOW)).toBe("offline");
  expect(await queueStatuses(db)).toEqual(["PENDING", "PENDING"]);
  expect((await db.orders.toArray())[0].syncStatus).toBe("PENDING");

  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("synced");
  expect(server.received.slice(0, 2)).toEqual(server.received.slice(2));
  expect(server.accepted.size).toBe(2);
});

test("operations left in PROCESSING by a crash are sent again", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(), CASH, NOW);
  await db.syncQueue.toCollection().modify({ status: "PROCESSING", attempts: 1 });
  const server = new FakeServer();
  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("synced");
  expect(await queueStatuses(db)).toEqual(["SYNCED", "SYNCED"]);
});

test("only an answer that names the operation counts as accepted", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(), null, NOW);
  const strange = { status: "OK" } as unknown as OperationResult;
  for (const answer of [[], [strange], [{ ...strange, operationId: (await db.syncQueue.toArray())[0].operationId }]]) {
    await db.syncQueue.toCollection().modify({ nextAttemptAt: 0 });
    expect(await sendWaitingSales(db, async () => answer.map((a) => ({ ...a, issues: [], inventoryLevels: [] })), () => NOW)).toBe("incomplete");
    expect(await queueStatuses(db)).toEqual(["PENDING"]);
  }
});

test("a refused order holds back its own payment, not other sales", async () => {
  const db = await newTerminal();
  const bad = ticket();
  await saveTicket(db, bad, null, NOW);
  const server = new FakeServer();
  server.answer = ({ orderId }) =>
    orderId === bad.localId ? { status: "REJECTED", message: "Wrong total" } : { status: "SYNCED", serverId: "x" };
  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("incomplete");
  await saveTicket(db, { ...bad, baseVersion: 1 }, CASH, NOW);
  await saveTicket(db, ticket(), CASH, NOW);
  expect(await sendWaitingSales(db, server.send, () => NOW + 10 * MINUTE)).toBe("synced");
  expect(await queueStatuses(db)).toEqual(["FAILED", "PENDING", "SYNCED", "SYNCED"]);
  expect((await db.syncQueue.toArray())[0].lastError).toBe("Wrong total");

  // After the cause is solved, a retry sends all of it.
  server.answer = () => ({ status: "SYNCED", serverId: "x" });
  await retryFailedSales(db, NOW);
  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("synced");
  expect(new Set(await queueStatuses(db))).toEqual(new Set(["SYNCED"]));
});

test("waits longer after each RETRY answer", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(), null, NOW);
  const server = new FakeServer();
  server.answer = () => ({ status: "RETRY", message: "Busy" });
  await sendWaitingSales(db, server.send, () => NOW);
  await sendWaitingSales(db, server.send, () => NOW + 1_000);
  expect(server.received).toHaveLength(1);
  await sendWaitingSales(db, server.send, () => NOW + 2_000);
  expect(server.received).toHaveLength(2);

  expect([1, 2, 3, 4, 5, 6, 50].map((n) => backoff(n, 1))).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000]);
  expect(backoff(1, 0)).toBe(1_500);
});

test("a disconnected terminal keeps its sales", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(), CASH, NOW);
  const refuse: SendOperations = async () => { throw new ApiError(401, "Unauthorized"); };
  expect(await sendWaitingSales(db, refuse, () => NOW)).toBe("revoked");
  expect(await queueStatuses(db)).toEqual(["PENDING", "PENDING"]);
  const server = new FakeServer();
  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("revoked");
  expect(server.received).toEqual([]);
  await db.terminal.update("current", { isRevoked: false });
  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("synced");
});

test("a change made while sending is not marked as sent", async () => {
  const db = await newTerminal();
  const first = ticket();
  await saveTicket(db, first, null, NOW);
  const server = new FakeServer();
  let isChanged = false;
  const changeMeanwhile: SendOperations = async (operations) => {
    if (!isChanged) {
      isChanged = true;
      await saveTicket(db, { ...first, baseVersion: 1, lines: [{ ...first.lines[0], quantity: 2 }] }, null, NOW);
      const results = await server.send(operations);
      return results;
    }
    // The first answer has been stored; the newer change still waits.
    expect((await db.orders.toArray())[0].syncStatus).toBe("PENDING");
    return server.send(operations);
  };
  expect(await sendWaitingSales(db, changeMeanwhile, () => NOW)).toBe("synced");
  expect((await db.orders.toArray())[0]).toMatchObject({ version: 2, syncStatus: "SYNCED" });
});

test("a sale the server flagged counts as sent and keeps the reason", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(), null, NOW);
  const server = new FakeServer();
  server.answer = () => ({
    status: "REQUIRES_RECONCILIATION", serverId: "x", issues: [{ code: "PRICE_MISMATCH", message: "Wrong price" }],
  });
  expect(await sendWaitingSales(db, server.send, () => NOW)).toBe("synced");
  expect(await db.syncQueue.toArray()).toMatchObject([{ status: "REQUIRES_RECONCILIATION", lastError: "Wrong price" }]);
  expect((await db.orders.toArray())[0].syncStatus).toBe("REQUIRES_RECONCILIATION");
});

test("sending never turns a waiting card payment into a confirmed one", async () => {
  const db = await newTerminal();
  const { payment } = await saveTicket(db, ticket(), CARD, NOW);
  const server = new FakeServer();
  await sendWaitingSales(db, server.send, () => NOW);
  expect((await db.payments.toArray())[0]).toMatchObject({ status: "PENDING", syncStatus: "SYNCED" });
  expect((await db.orders.toArray())[0].status).toBe("AWAITING_PAYMENT");
  await markPaymentFailed(db, payment!.localId, NOW);
  expect((await db.payments.toArray())[0].syncStatus).toBe("PENDING");
  await sendWaitingSales(db, server.send, () => NOW);
  expect(server.received).toHaveLength(3);
});

test("being offline for a long time is one log entry", async () => {
  const db = await newTerminal();
  await saveTicket(db, ticket(), null, NOW);
  const offline: SendOperations = async () => { throw new TypeError("Failed to fetch"); };
  for (let i = 0; i < 5; i++) await sendWaitingSales(db, offline, () => NOW + i);
  await sendWaitingSales(db, new FakeServer().send, () => NOW + 9);
  expect((await db.syncLog.toArray()).map((e) => e.result)).toEqual(["offline", "synced"]);
});

test("numbering continues after the browser lost its data", async () => {
  const db = new PosDatabase(randomUUID());
  await settle(() => saveRegistration(db, {
    id: "d1", name: "Counter", number: 1, lastOrderNumber: 57, restaurant: { id: "r1", name: "HalalBite" },
  }));
  expect((await db.terminal.get("current"))?.lastOrderNumber).toBe(57);
});
