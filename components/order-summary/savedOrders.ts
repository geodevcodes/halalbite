import type { SavedOrder } from "@/lib/orders/hooks";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { fromMinor } from "@/lib/orders/totals";
import type { OrderSummaryRecord } from "./types";

/** Shows an order stored on this terminal in the Order Summary list. */
export function toOrderSummaryRecord({
  order,
  items,
  payments,
}: SavedOrder): OrderSummaryRecord {
  const created = new Date(order.createdAt);
  const payment = payments.find(({ status }) => status !== "FAILED");
  const method = payment && PAYMENT_METHOD_LABELS[payment.method];
  return {
    id: order.localId,
    orderNumber: order.number,
    time: created.toLocaleString([], {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
    rawTimestamp: created.toISOString(),
    orderType: order.type,
    roomTable: order.tableName
      ? `${order.type} - ${order.tableName}`
      : order.type,
    customer: order.customerName,
    customerPhone: order.customerPhone || undefined,
    waiter: order.cashierName,
    status: order.status === "PAID" ? "Settled" : "Running",
    subtotal: fromMinor(order.subtotalMinor),
    discount: fromMinor(order.discountMinor),
    tax: fromMinor(order.taxMinor),
    netAmount: fromMinor(order.totalMinor),
    items: items.map((item) => ({
      id: item.localId,
      name: item.name,
      quantity: item.quantity,
      unitPrice: fromMinor(item.unitPriceMinor),
      totalPrice: fromMinor(item.unitPriceMinor * item.quantity),
    })),
    paymentMethod: !method
      ? "Unpaid"
      : payment.status === "CONFIRMED"
        ? method
        : `${method} (not confirmed)`,
    kotPrintedCount: 0,
    receiptPrintedCount: 0,
  };
}
