"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db, UNSENT_STATUSES, type LocalOperation } from "@/lib/db/pos-db";

const MAX_REVIEW_SHOWN = 20;
const MAX_HISTORY_SHOWN = 10;

/** How far sending this terminal's sales has got. Undefined while loading. */
export function useSalesSync() {
  return useLiveQuery(async () => {
    const terminal = await db.terminal.get("current");
    const count = (status: string) =>
      db.syncQueue.where("status").equals(status).count();
    const unsent = await db.syncQueue
      .where("status")
      .anyOf(UNSENT_STATUSES)
      .toArray();
    const failed = await db.syncQueue
      .where("status")
      .equals("FAILED")
      .sortBy("sequence");
    const review = await db.syncQueue
      .where("status")
      .equals("REQUIRES_RECONCILIATION")
      .reverse()
      .sortBy("sequence");
    const describe = async (operations: LocalOperation[]) => {
      const orders = await db.orders.bulkGet(operations.map((o) => o.orderId));
      return operations.map((operation, index) => ({
        operationId: operation.operationId,
        orderNumber: orders[index]?.number ?? "?",
        type: operation.type,
        error: operation.lastError,
      }));
    };
    return {
      isConnected: !!terminal,
      isRevoked: !!terminal?.isRevoked,
      lastSentAt: terminal?.lastSalesSyncAt ?? null,
      waitingOrderCount: new Set(
        unsent.filter((o) => o.type === "ORDER_SAVED").map((o) => o.orderId),
      ).size,
      waitingPaymentCount: unsent.filter((o) => o.type === "PAYMENT_SAVED")
        .length,
      waitingCount: (await count("PENDING")) + (await count("PROCESSING")),
      isSending: (await count("PROCESSING")) > 0,
      reviewCount: review.length,
      review: await describe(review.slice(0, MAX_REVIEW_SHOWN)),
      failed: await describe(failed),
      history: await db.syncLog
        .orderBy("id")
        .reverse()
        .limit(MAX_HISTORY_SHOWN)
        .toArray(),
    };
  });
}
