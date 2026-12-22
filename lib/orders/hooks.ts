"use client";

import { useLiveQuery } from "dexie-react-hooks";
import {
  db,
  type LocalOrder,
  type LocalOrderItem,
  type LocalPayment,
} from "@/lib/db/pos-db";

export interface SavedOrder {
  order: LocalOrder;
  items: LocalOrderItem[];
  /** Newest first. */
  payments: LocalPayment[];
}

async function withDetails(orders: LocalOrder[]): Promise<SavedOrder[]> {
  const ids = orders.map((order) => order.localId);
  const [items, payments] = await Promise.all([
    db.orderItems.where("orderId").anyOf(ids).toArray(),
    db.payments.where("orderId").anyOf(ids).toArray(),
  ]);
  const itemsByOrder = Map.groupBy(items, (item) => item.orderId);
  const paymentsByOrder = Map.groupBy(payments, (payment) => payment.orderId);
  return orders.map((order) => ({
    order,
    items: (itemsByOrder.get(order.localId) ?? []).sort(
      (a, b) => a.position - b.position,
    ),
    payments: (paymentsByOrder.get(order.localId) ?? []).sort(
      (a, b) => b.createdAt - a.createdAt,
    ),
  }));
}

/** One order. Undefined while loading, null if it is not on this terminal. */
export function useSavedOrder(localId: string | null) {
  const result = useLiveQuery(async () => {
    const order = localId ? await db.orders.get(localId) : undefined;
    return { localId, saved: order ? (await withDetails([order]))[0] : null };
  }, [localId]);
  // Right after localId changes, the hook still returns the previous order.
  return result?.localId === localId ? result.saved : undefined;
}

/** Every order on this terminal, newest first. Undefined while loading. */
export function useSavedOrders() {
  return useLiveQuery(async () =>
    withDetails(await db.orders.orderBy("createdAt").reverse().toArray()),
  );
}

/** Orders that still have to be paid. Undefined while loading. */
export function useOpenOrders() {
  return useLiveQuery(async () =>
    withDetails(
      await db.orders
        .where("status")
        .anyOf("OPEN", "AWAITING_PAYMENT")
        .sortBy("createdAt"),
    ),
  );
}
