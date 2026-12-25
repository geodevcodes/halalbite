import { ApiError, isUnreachable } from "@/lib/catalog/api";
import type {
  LocalOperation,
  PosDatabase,
  SalesSyncResult,
  SyncStatus,
} from "@/lib/db/pos-db";
import { storeLevel } from "@/lib/inventory/stock";
import type { OperationResult, SendOperations } from "./api";

const MAX_BATCH = 25;
const MAX_BATCH_BYTES = 500_000;
const MAX_LOG_ENTRIES = 200;
const FIRST_DELAY_MS = 2_000;
const LONGEST_DELAY_MS = 30_000;

/** 2, 4, 8 ... up to 30 seconds, a little spread out between terminals. */
export function backoff(attempt: number, random = Math.random()): number {
  const delay = Math.min(
    FIRST_DELAY_MS * 2 ** Math.max(0, Math.min(attempt, 20) - 1),
    LONGEST_DELAY_MS,
  );
  return Math.round(delay * (0.75 + random / 4));
}

/**
 * Sends everything that is waiting, oldest first. The caller must make sure
 * that only one window does this at a time.
 *
 * An operation only counts as sent when the server's answer names it. In every
 * other case it stays in the queue, and the server recognises it if it had
 * arrived after all.
 */
export async function sendWaitingSales(
  db: PosDatabase,
  send: SendOperations,
  now: () => number = Date.now,
): Promise<SalesSyncResult> {
  const terminal = await db.terminal.get("current");
  if (!terminal) return "not-registered";

  // Whoever was sending these was closed before it could note the answer.
  await db.syncQueue
    .where("status")
    .equals("PROCESSING")
    .modify({ status: "PENDING", updatedAt: now() });
  if (terminal.isRevoked) return "revoked";

  let sentCount = 0;
  let failedCount = 0;
  let waitCount = 0;
  let message: string | null = null;
  for (;;) {
    const batch = await takeBatch(db, now());
    if (batch.length === 0) break;
    try {
      const outcome = await storeResults(db, batch, await send(batch), now());
      sentCount += outcome.sentCount;
      failedCount += outcome.failedCount;
      waitCount += outcome.waitCount;
      message = outcome.message ?? message;
    } catch (error) {
      const result = await handleFailure(db, batch, error, now());
      await log(db, {
        at: now(),
        result,
        sentCount,
        failedCount,
        message: describe(error),
      });
      return result;
    }
  }
  const result = failedCount + waitCount > 0 ? "incomplete" : "synced";
  if (sentCount + failedCount + waitCount > 0) {
    await log(db, { at: now(), result, sentCount, failedCount, message });
  }
  return result;
}

/** Marks the next operations as being sent, and returns them. */
function takeBatch(db: PosDatabase, now: number): Promise<LocalOperation[]> {
  return db.transaction("rw", db.syncQueue, async () => {
    const unsent = await db.syncQueue
      .where("status")
      .anyOf("PENDING", "FAILED")
      .sortBy("sequence");
    const batch: LocalOperation[] = [];
    const blockedOrders = new Set<string>();
    let size = 0;
    for (const operation of unsent) {
      // Changes to an order build on each other, so later ones wait.
      if (blockedOrders.has(operation.orderId)) continue;
      if (operation.status === "FAILED" || operation.nextAttemptAt > now) {
        blockedOrders.add(operation.orderId);
        continue;
      }
      size += JSON.stringify(operation.payload).length;
      const isFull = batch.length === MAX_BATCH || size > MAX_BATCH_BYTES;
      if (isFull && batch.length > 0) break;
      batch.push(operation);
    }
    for (const { sequence, attempts } of batch) {
      await db.syncQueue.update(sequence, {
        status: "PROCESSING",
        attempts: attempts + 1,
        updatedAt: now,
      });
    }
    return batch.map((operation) => ({
      ...operation,
      attempts: operation.attempts + 1,
    }));
  });
}

const NEW_STATUS: Record<OperationResult["status"], SyncStatus> = {
  SYNCED: "SYNCED",
  REQUIRES_RECONCILIATION: "REQUIRES_RECONCILIATION",
  REJECTED: "FAILED",
  RETRY: "PENDING",
};

const NO_ANSWER: Pick<OperationResult, "status" | "serverId" | "message" | "issues" | "inventoryLevels"> = {
  status: "RETRY",
  serverId: null,
  message: "The server did not answer for this one",
  issues: [],
  inventoryLevels: [],
};

function storeResults(
  db: PosDatabase,
  batch: LocalOperation[],
  results: OperationResult[],
  now: number,
) {
  const resultsById = new Map(results.map((r) => [r.operationId, r]));
  const tables = [
    db.syncQueue,
    db.orders,
    db.payments,
    db.terminal,
    db.inventoryLevels,
    db.inventoryMovements,
  ];
  return db.transaction("rw", tables, async () => {
    let sentCount = 0;
    let failedCount = 0;
    let waitCount = 0;
    let message: string | null = null;
    for (const operation of batch) {
      const result = resultsById.get(operation.operationId) ?? NO_ANSWER;
      // An answer this version does not know is not an acceptance.
      const status = NEW_STATUS[result.status] ?? "PENDING";
      const problem =
        result.issues.map((issue) => issue.message).join(". ") ||
        result.message;
      if (status === "FAILED") failedCount++;
      else if (status === "PENDING") waitCount++;
      else {
        sentCount++;
        // Together: the new level already includes this order's movements.
        await db.inventoryMovements
          .where("operationId")
          .equals(operation.operationId)
          .modify({ syncStatus: "SYNCED" });
        for (const level of result.inventoryLevels) await storeLevel(db, level);
      }
      message = problem ?? message;

      await db.syncQueue.update(operation.sequence, {
        status,
        lastError: problem,
        nextAttemptAt:
          status === "PENDING" ? now + backoff(operation.attempts) : 0,
        updatedAt: now,
      });
      await updateRecord(db, operation, status, result.serverId);
    }
    if (sentCount > 0) {
      await db.terminal.update("current", { lastSalesSyncAt: now });
    }
    return { sentCount, failedCount, waitCount, message };
  });
}

/** Shows the outcome on the order or payment, unless it changed again since. */
async function updateRecord(
  db: PosDatabase,
  operation: LocalOperation,
  syncStatus: SyncStatus,
  serverId: string | null,
) {
  const changes = serverId ? { serverId } : {};
  if (operation.type === "ORDER_SAVED") {
    const { localId, version } = operation.payload.order;
    const order = await db.orders.get(localId);
    if (!order) return;
    await db.orders.update(localId, {
      ...changes,
      ...(order.version === version ? { syncStatus } : {}),
    });
  } else if (operation.type === "PAYMENT_SAVED") {
    const { localId, status } = operation.payload.payment;
    const payment = await db.payments.get(localId);
    if (!payment) return;
    await db.payments.update(localId, {
      ...changes,
      ...(payment.status === status ? { syncStatus } : {}),
    });
  }
}

/** The request as a whole failed. Nobody knows whether it arrived. */
async function handleFailure(
  db: PosDatabase,
  batch: LocalOperation[],
  error: unknown,
  now: number,
): Promise<SalesSyncResult> {
  const lastError = describe(error);
  await db.transaction("rw", db.syncQueue, async () => {
    for (const { sequence } of batch) {
      await db.syncQueue.update(sequence, {
        status: "PENDING",
        lastError,
        updatedAt: now,
      });
    }
  });
  if (error instanceof ApiError && error.status === 401) {
    await db.terminal.update("current", { isRevoked: true });
    return "revoked";
  }
  if (isUnreachable(error)) return "offline";
  console.error("Sales could not be sent:", lastError);
  return "error";
}

function describe(error: unknown): string {
  if (error instanceof ApiError) {
    return `The server answered ${error.status}: ${error.message}`;
  }
  if (isUnreachable(error)) return "The server could not be reached";
  return error instanceof Error ? error.message : String(error);
}

type LogEntry = Parameters<PosDatabase["syncLog"]["add"]>[0];

function log(db: PosDatabase, entry: LogEntry) {
  return db.transaction("rw", db.syncLog, async () => {
    // Being offline for an hour is one event, not sixty.
    const last = await db.syncLog.orderBy("id").last();
    if (
      last?.result === entry.result &&
      last.message === entry.message &&
      entry.sentCount + entry.failedCount === 0
    ) {
      return;
    }
    const id = await db.syncLog.add(entry);
    await db.syncLog.where("id").belowOrEqual(id - MAX_LOG_ENTRIES).delete();
  });
}

/** Lets refused operations be sent again, after someone solved the cause. */
export async function retryFailedSales(
  db: PosDatabase,
  now = Date.now(),
): Promise<void> {
  await db.syncQueue.where("status").equals("FAILED").modify({
    status: "PENDING",
    nextAttemptAt: 0,
    updatedAt: now,
  });
}

/** Sends sales now, without waiting for the delay after an earlier problem. */
export async function skipDelays(db: PosDatabase): Promise<void> {
  await db.syncQueue
    .where("status")
    .equals("PENDING")
    .modify({ nextAttemptAt: 0 });
}
