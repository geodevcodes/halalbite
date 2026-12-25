import type { LocalOrder, PaymentMethod } from "@/lib/db/pos-db";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  CARD: "Card",
  POS_TERMINAL: "POS terminal",
  TRANSFER: "Transfer",
};

/** What a message to the server, or its answer, is about. */
export function operationLabel(type: string, orderNumber: string | null) {
  if (type === "DRAWER_SAVED") return "Cash drawer";
  return `${type === "ORDER_SAVED" ? "Order" : "Payment for"} #${orderNumber ?? "?"}`;
}

/** What the ticket and lists call the customer. */
export function customerLabel({
  type,
  tableName,
  customerName,
  customerPhone,
}: Pick<
  LocalOrder,
  "type" | "tableName" | "customerName" | "customerPhone"
>): string {
  if (tableName) return `Table ${tableName}`;
  const name =
    customerName ||
    (type === "Take Away" || type === "Delivery"
      ? `${type} Customer`
      : "Cash Customer");
  return customerPhone ? `${name} | ${customerPhone}` : name;
}
