import type {
  LocalKitchenOrder,
  LocalOrder,
  LocalOrderItem,
  LocalPayment,
  LocalPrintJob,
  LocalSettings,
} from "@/lib/db/pos-db";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";

/** Everything on the paper, worked out before printing. */
export interface Receipt {
  kind: LocalPrintJob["kind"];
  title: string;
  restaurantName: string;
  address: string;
  phone: string;
  footer: string;
  orderNumber: string;
  orderType: string;
  tableName: string | null;
  customerName: string;
  customerPhone: string;
  date: string;
  cashierName: string;
  items: { name: string; quantity: number; unitPrice: string; total: string }[];
  /** Label and amount. */
  totals: [string, string][];
  total: string;
  /** Label and value. Always says whether the money was received. */
  payment: [string, string][];
  /** Shown from the second print on. */
  copy: number;
}

export function formatMoney(minor: number, currency: string): string {
  const amount = (minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency === "NGN" ? `₦${amount}` : `${currency} ${amount}`;
}

/** Needs only what is stored on the terminal. */
export function buildReceipt(input: {
  kind: LocalPrintJob["kind"];
  order: LocalOrder;
  items: LocalOrderItem[];
  payments: LocalPayment[];
  settings: Pick<
    LocalSettings,
    "receiptAddress" | "receiptPhone" | "receiptFooter"
  >;
  restaurantName: string;
  copy: number;
}): Receipt {
  const { kind, order, items, payments, settings, restaurantName, copy } = input;
  const money = (minor: number) => formatMoney(minor, order.currency);
  const payment = payments.find(({ status }) => status !== "FAILED");
  const isPaid = payment?.status === "CONFIRMED";
  const rate = `${order.taxRateBps / 100}%`;

  const totals: [string, string][] = [["Subtotal", money(order.subtotalMinor)]];
  if (order.discountMinor > 0) {
    totals.push([
      `Discount (${order.discountBps / 100}%)`,
      `-${money(order.discountMinor)}`,
    ]);
  }
  totals.push([
    order.pricesIncludeTax ? `Tax included (${rate})` : `Tax (${rate})`,
    money(order.taxMinor),
  ]);

  const paymentLines: [string, string][] = [];
  if (payment) {
    paymentLines.push(["Payment", PAYMENT_METHOD_LABELS[payment.method]]);
    if (isPaid && payment.method === "CASH") {
      paymentLines.push(["Received", money(payment.tenderedMinor)]);
      paymentLines.push(["Change", money(payment.changeMinor)]);
    }
    if (payment.reference) paymentLines.push(["Reference", payment.reference]);
  }
  paymentLines.push([
    "Status",
    isPaid ? "PAID" : payment ? "NOT CONFIRMED" : "NOT PAID",
  ]);

  return {
    kind,
    title:
      kind === "KITCHEN"
        ? order.version > 1
          ? "Kitchen order - changed"
          : "Kitchen order"
        : isPaid
          ? "Receipt"
          : "Bill - not a receipt",
    restaurantName,
    address: settings.receiptAddress,
    phone: settings.receiptPhone,
    footer: settings.receiptFooter,
    orderNumber: order.number,
    orderType: order.type,
    tableName: order.tableName,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    date: new Date(payment?.createdAt ?? order.createdAt).toLocaleString(),
    cashierName: order.cashierName,
    items: items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unitPrice: money(item.unitPriceMinor),
      total: money(item.unitPriceMinor * item.quantity),
    })),
    totals,
    total: money(order.totalMinor),
    payment: paymentLines,
    copy,
  };
}

/** A kitchen order for any terminal's order; the kitchen has no prices. */
export function buildKitchenPaper(
  order: LocalKitchenOrder,
  restaurantName: string,
): Receipt {
  return {
    kind: "KITCHEN",
    title: order.version > 1 ? "Kitchen order - changed" : "Kitchen order",
    restaurantName,
    address: "",
    phone: "",
    footer: "",
    orderNumber: order.number,
    orderType: order.type,
    tableName: order.tableName,
    customerName: order.customerName,
    customerPhone: "",
    date: new Date(order.placedAt).toLocaleString(),
    cashierName: order.cashierName,
    items: order.items.map(({ name, quantity }) => ({
      name,
      quantity,
      unitPrice: "",
      total: "",
    })),
    totals: [],
    total: "",
    payment: [],
    copy: 1,
  };
}
