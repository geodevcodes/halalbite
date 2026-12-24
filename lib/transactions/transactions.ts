import type {
  LocalOrder,
  LocalOrderItem,
  LocalPayment,
  PaymentMethod,
  PosDatabase,
} from "@/lib/db/pos-db";
import { UNSENT_STATUSES } from "@/lib/db/pos-db";
import type { ReportRange } from "@/lib/reports/sales-report";

/** WAITING: nothing has confirmed that the money arrived. */
export type PaymentOutcome = "PAID" | "WAITING" | "FAILED";

/** A payment and its order, whichever terminal it was made on. In kobo. */
export interface Transaction {
  id: string;
  method: PaymentMethod;
  outcome: PaymentOutcome;
  amountMinor: number;
  tenderedMinor: number;
  changeMinor: number;
  /** The provider's transaction number, if a manager confirmed it by hand. */
  reference: string | null;
  paidAt: number;
  cashierName: string;
  deviceName: string;
  /** Still only on this terminal. The server's own answers leave it out. */
  isUnsent?: boolean;
  order: Pick<
    LocalOrder,
    | "number"
    | "tableName"
    | "customerName"
    | "pricesIncludeTax"
    | "subtotalMinor"
    | "discountMinor"
    | "taxMinor"
    | "totalMinor"
  > & {
    id: string;
    type: string;
    items: Pick<LocalOrderItem, "name" | "quantity" | "unitPriceMinor">[];
  };
}

export interface TransactionFilter {
  method: PaymentMethod | null;
  outcome: PaymentOutcome | null;
  /** Part of an order number, customer, cashier or reference. */
  search: string;
}

/** What each outcome adds up to, whichever of them the list shows. */
export type TransactionTotals = Record<
  PaymentOutcome,
  { amountMinor: number; count: number }
>;

export interface TransactionPage {
  payments: Transaction[];
  /** Null on every page but the first. */
  totals: TransactionTotals | null;
  /** Set when there are more. */
  nextCursor: string | null;
}

const outcomeOf = ({ status }: LocalPayment): PaymentOutcome =>
  status === "CONFIRMED" ? "PAID" : status === "FAILED" ? "FAILED" : "WAITING";

/**
 * This terminal's own payments, newest first. Works offline. Null if it is not
 * connected. The server filters the same way in payments.service.ts.
 */
export async function readLocalTransactions(
  db: PosDatabase,
  { from, to }: Pick<ReportRange, "from" | "to">,
  { method, outcome, search }: TransactionFilter,
  limit: number,
) {
  const terminal = await db.terminal.get("current");
  if (!terminal) return null;
  const payments = await db.payments
    .where("createdAt")
    .between(from, to, true, false)
    .reverse()
    .toArray();
  const orders = await db.orders.bulkGet(payments.map((p) => p.orderId));
  const text = search.trim().replace(/^#/, "").toLowerCase();

  const totals: TransactionTotals = {
    PAID: { amountMinor: 0, count: 0 },
    WAITING: { amountMinor: 0, count: 0 },
    FAILED: { amountMinor: 0, count: 0 },
  };
  const found: { payment: LocalPayment; order: LocalOrder }[] = [];
  payments.forEach((payment, index) => {
    const order = orders[index];
    if (!order || (method && payment.method !== method)) return;
    const searchable = [
      order.number,
      order.customerName,
      payment.cashierName,
      payment.reference ?? "",
    ];
    if (!searchable.some((part) => part.toLowerCase().includes(text))) return;
    const total = totals[outcomeOf(payment)];
    total.amountMinor += payment.amountMinor;
    total.count++;
    if (!outcome || outcomeOf(payment) === outcome) {
      found.push({ payment, order });
    }
  });

  const shown = found.slice(0, limit);
  const items = await db.orderItems
    .where("orderId")
    .anyOf(shown.map(({ order }) => order.localId))
    .toArray();
  const itemsByOrder = Map.groupBy(items, (item) => item.orderId);
  return {
    totals,
    hasMore: found.length > limit,
    payments: shown.map(
      ({ payment, order }): Transaction => ({
        id: payment.localId,
        method: payment.method,
        outcome: outcomeOf(payment),
        amountMinor: payment.amountMinor,
        tenderedMinor: payment.tenderedMinor,
        changeMinor: payment.changeMinor,
        reference: payment.reference ?? null,
        paidAt: payment.createdAt,
        cashierName: payment.cashierName,
        deviceName: terminal.deviceName,
        isUnsent: UNSENT_STATUSES.includes(payment.syncStatus),
        order: {
          id: order.localId,
          number: order.number,
          type: order.type,
          tableName: order.tableName,
          customerName: order.customerName,
          pricesIncludeTax: order.pricesIncludeTax,
          subtotalMinor: order.subtotalMinor,
          discountMinor: order.discountMinor,
          taxMinor: order.taxMinor,
          totalMinor: order.totalMinor,
          items: (itemsByOrder.get(order.localId) ?? []).sort(
            (a, b) => a.position - b.position,
          ),
        },
      }),
    ),
  };
}
