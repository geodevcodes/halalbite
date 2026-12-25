import type {
  LocalOperation,
  LocalOrder,
  LocalOrderItem,
  LocalPayment,
  LocalStaffMember,
  LocalTerminal,
  OrderType,
  PaymentMethod,
  PosDatabase,
} from "@/lib/db/pos-db";
import { takeDrawer } from "@/lib/drawers/current";
import { movementsFor } from "@/lib/inventory/movements";
import { readStock } from "@/lib/inventory/stock";
import { readCashier } from "@/lib/session/session";
import { calculateTotals, type Pricing } from "./totals";

/** What the cashier entered. Totals are always calculated here, not passed in. */
export interface Ticket {
  /** Chosen when the ticket is opened, so saving twice cannot make two orders. */
  localId: string;
  /** The version being changed, or null for a new order. */
  baseVersion: number | null;
  type: OrderType;
  tableId: string | null;
  tableName: string | null;
  customerName: string;
  customerPhone: string;
  /** The menu stored when the ticket was opened. A saved order keeps its own. */
  catalogRevision: number;
  /** The rates shown on the ticket. A saved order keeps its own. */
  pricing: Pricing;
  discountBps: number;
  lines: {
    productId: string;
    name: string;
    unitPriceMinor: number;
    quantity: number;
  }[];
}

export interface Tender {
  method: PaymentMethod;
  /** What the customer handed over. Only used for cash. */
  tenderedMinor: number;
  /**
   * For anything but cash: the cashier saw the card machine approve it, or the
   * transfer arrive. Without this the payment waits, and is not a sale yet.
   */
  isReceived?: boolean;
}

/** A reason a sale was not saved, worded for the cashier. */
export class OrderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderError";
  }
}

const saleTables = (db: PosDatabase) => [
  db.terminal,
  db.session,
  db.staff,
  db.settings,
  db.orders,
  db.orderItems,
  db.payments,
  db.drawers,
  db.syncQueue,
  db.inventoryLevels,
  db.inventoryMovements,
];

/**
 * Saves a ticket and, if given, its payment. The order, its items, the payment
 * and the operations for the server are stored together or not at all: when
 * this resolves the sale is on the disk, and when it throws nothing changed.
 */
export function saveTicket(
  db: PosDatabase,
  ticket: Ticket,
  tender: Tender | null = null,
  now = Date.now(),
): Promise<{ order: LocalOrder; payment: LocalPayment | null }> {
  return db.transaction("rw", saleTables(db), async () => {
    const { terminal, cashier } = await requireCashier(db, now);
    assertValidLines(ticket);

    const existing = await db.orders.get(ticket.localId);
    if (existing) {
      assertCanChange(existing);
      if (existing.version !== ticket.baseVersion) {
        throw new OrderError(
          "This order was changed in another window. Open it again.",
        );
      }
    } else if (ticket.baseVersion !== null) {
      throw new OrderError("This order is not on this terminal.");
    }
    await assertTableIsFree(db, ticket);

    const order = await writeOrder(db, ticket, existing, terminal, cashier, now);
    const payment = tender
      ? await writePayment(db, order, tender, terminal, cashier, now)
      : null;
    return {
      order: (await db.orders.get(order.localId)) ?? order,
      payment,
    };
  });
}

/** Moves an unpaid order to another table, for example after a double booking. */
export async function moveOrder(
  db: PosDatabase,
  orderId: string,
  table: { id: string; name: string },
  now = Date.now(),
): Promise<LocalOrder> {
  const order = await db.orders.get(orderId);
  if (!order) throw new OrderError("This order is not on this terminal.");
  const items = await db.orderItems
    .where("orderId")
    .equals(orderId)
    .sortBy("position");
  const { order: moved } = await saveTicket(
    db,
    {
      localId: orderId,
      // Refused below if another window changes the order in the meantime.
      baseVersion: order.version,
      type: order.type,
      tableId: table.id,
      tableName: table.name,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      catalogRevision: order.catalogRevision,
      pricing: order,
      discountBps: order.discountBps,
      lines: items.map(({ productId, name, unitPriceMinor, quantity }) => ({
        productId,
        name,
        unitPriceMinor,
        quantity,
      })),
    },
    null,
    now,
  );
  return moved;
}

/**
 * Records that a card or transfer payment did not go through, so the order can
 * be paid another way. The failed payment stays on record.
 */
export const markPaymentFailed = (
  db: PosDatabase,
  paymentId: string,
  now = Date.now(),
) => endWaiting(db, paymentId, "FAILED", now);

/** The cashier saw the money of a waiting payment arrive: the order is paid. */
export const markPaymentReceived = (
  db: PosDatabase,
  paymentId: string,
  now = Date.now(),
) => endWaiting(db, paymentId, "CONFIRMED", now);

function endWaiting(
  db: PosDatabase,
  paymentId: string,
  status: "CONFIRMED" | "FAILED",
  now: number,
): Promise<void> {
  return db.transaction("rw", saleTables(db), async () => {
    const { terminal, cashier } = await requireCashier(db, now);
    const payment = await db.payments.get(paymentId);
    if (payment?.status !== "PENDING") {
      throw new OrderError("This payment is no longer waiting.");
    }
    const ended: LocalPayment = {
      ...payment,
      status,
      // Whoever confirms it answers for it.
      ...(status === "CONFIRMED" && {
        cashierId: cashier.id,
        cashierName: cashier.name,
        drawerId: (await takeDrawer(db, terminal, cashier, now)).localId,
      }),
      syncStatus: "PENDING",
      updatedAt: now,
    };
    await db.payments.put(ended);
    await db.orders.update(payment.orderId, {
      status: status === "CONFIRMED" ? "PAID" : "OPEN",
      updatedAt: now,
    });
    await enqueue(db, ended, now, {
      type: "PAYMENT_SAVED",
      payload: { payment: ended },
    });
  });
}

export async function requireCashier(db: PosDatabase, now: number) {
  const terminal = await db.terminal.get("current");
  if (!terminal) throw new OrderError("This terminal is not connected.");
  if (terminal.isRevoked) {
    throw new OrderError(
      "This terminal was disconnected. A manager has to reconnect it before it can take orders.",
    );
  }
  const cashier = await readCashier(db, now);
  if (!cashier) throw new OrderError("Sign in again to save this order.");
  return { terminal, cashier };
}

function assertValidLines({ lines, discountBps }: Ticket) {
  const isValid = lines.every(
    ({ unitPriceMinor, quantity }) =>
      Number.isSafeInteger(unitPriceMinor) &&
      unitPriceMinor >= 0 &&
      Number.isSafeInteger(quantity) &&
      quantity > 0,
  );
  if (lines.length === 0 || !isValid) {
    throw new OrderError("Add at least one item to the order.");
  }
  if (!Number.isSafeInteger(discountBps) || discountBps < 0) {
    throw new OrderError("The discount is not valid.");
  }
}

function assertCanChange(order: LocalOrder) {
  if (order.status === "PAID") {
    throw new OrderError(`Order ${order.number} is already paid.`);
  }
  if (order.status === "AWAITING_PAYMENT") {
    throw new OrderError(
      `Order ${order.number} has a payment that is not confirmed yet.`,
    );
  }
}

async function assertTableIsFree(db: PosDatabase, ticket: Ticket) {
  if (!ticket.tableId) return;
  const other = await db.orders
    .where("tableId")
    .equals(ticket.tableId)
    .filter((o) => o.status !== "PAID" && o.localId !== ticket.localId)
    .first();
  if (other) {
    throw new OrderError(
      `${ticket.tableName ?? "This table"} already has order ${other.number}.`,
    );
  }
}

async function writeOrder(
  db: PosDatabase,
  ticket: Ticket,
  existing: LocalOrder | undefined,
  terminal: LocalTerminal,
  cashier: LocalStaffMember,
  now: number,
): Promise<LocalOrder> {
  const settings = await db.settings.get("current");
  if (!settings) throw new OrderError("The tax settings are not stored yet.");
  const maxDiscountBps = Math.max(
    settings.maxDiscountBps,
    existing?.discountBps ?? 0,
  );
  if (ticket.discountBps > maxDiscountBps) {
    throw new OrderError(
      `The largest discount allowed is ${maxDiscountBps / 100}%.`,
    );
  }

  const previousItems = await db.orderItems
    .where("orderId")
    .equals(ticket.localId)
    .sortBy("position");
  if (existing && isUnchanged(existing, previousItems, ticket)) return existing;

  if (settings.negativeStockPolicy === "BLOCK") {
    await assertInStock(db, previousItems, ticket.lines);
  }

  let number = existing?.number;
  if (!number) {
    if (terminal.deviceNumber === null) {
      throw new OrderError(
        "Connect this terminal to the internet once to finish its update.",
      );
    }
    const count = terminal.lastOrderNumber + 1;
    await db.terminal.update("current", { lastOrderNumber: count });
    number = `${terminal.deviceNumber}-${count}`;
  }

  const pricing: Pricing = existing ?? ticket.pricing;
  const order: LocalOrder = {
    localId: ticket.localId,
    serverId: existing?.serverId ?? null,
    restaurantId: terminal.restaurantId,
    deviceId: existing?.deviceId ?? terminal.deviceId,
    number,
    type: ticket.type,
    tableId: ticket.tableId,
    tableName: ticket.tableName,
    customerName: ticket.customerName,
    customerPhone: ticket.customerPhone,
    status: "OPEN",
    currency: existing?.currency ?? settings.currency,
    taxRateBps: pricing.taxRateBps,
    pricesIncludeTax: pricing.pricesIncludeTax,
    discountBps: ticket.discountBps,
    ...calculateTotals(ticket.lines, pricing, ticket.discountBps),
    catalogRevision: existing?.catalogRevision ?? ticket.catalogRevision,
    cashierId: existing?.cashierId ?? cashier.id,
    cashierName: existing?.cashierName ?? cashier.name,
    version: (existing?.version ?? 0) + 1,
    syncStatus: "PENDING",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (!Number.isSafeInteger(order.totalMinor)) {
    throw new OrderError("The order total is too large.");
  }

  const items: LocalOrderItem[] = ticket.lines.map((line, position) => ({
    ...line,
    localId:
      previousItems.find((item) => item.productId === line.productId)
        ?.localId ?? crypto.randomUUID(),
    orderId: order.localId,
    position,
  }));
  await db.orders.put(order);
  await db.orderItems.bulkDelete(previousItems.map((item) => item.localId));
  await db.orderItems.bulkAdd(items);
  const operationId = await enqueue(
    db,
    { orderId: order.localId, deviceId: terminal.deviceId },
    now,
    { type: "ORDER_SAVED", payload: { order, items } },
  );
  await db.inventoryMovements.bulkAdd(
    movementsFor(order, previousItems, items, operationId, now),
  );
  return order;
}

/** Only looks at what this change adds; the rest was already taken. */
async function assertInStock(
  db: PosDatabase,
  previousItems: LocalOrderItem[],
  lines: Ticket["lines"],
) {
  const stock = await readStock(db);
  for (const { productId, name, quantity } of lines) {
    const left = stock.get(productId);
    const previous =
      previousItems.find((item) => item.productId === productId)?.quantity ?? 0;
    const added = quantity - previous;
    if (left !== undefined && added > 0 && added > left) {
      throw new OrderError(
        left > 0 ? `Only ${left} more ${name} in stock.` : `${name} is out of stock.`,
      );
    }
  }
}

function isUnchanged(
  order: LocalOrder,
  items: LocalOrderItem[],
  ticket: Ticket,
) {
  return (
    order.type === ticket.type &&
    order.tableId === ticket.tableId &&
    order.customerName === ticket.customerName &&
    order.customerPhone === ticket.customerPhone &&
    order.discountBps === ticket.discountBps &&
    items.length === ticket.lines.length &&
    items.every((item, index) => {
      const line = ticket.lines[index];
      return (
        item.productId === line.productId &&
        item.quantity === line.quantity &&
        item.unitPriceMinor === line.unitPriceMinor
      );
    })
  );
}

async function writePayment(
  db: PosDatabase,
  order: LocalOrder,
  { method, tenderedMinor, isReceived }: Tender,
  terminal: LocalTerminal,
  cashier: LocalStaffMember,
  now: number,
): Promise<LocalPayment> {
  const isCash = method === "CASH";
  const isConfirmed = isCash || isReceived === true;
  if (
    isCash &&
    (!Number.isSafeInteger(tenderedMinor) || tenderedMinor < order.totalMinor)
  ) {
    throw new OrderError("The cash received is less than the total.");
  }
  const payment: LocalPayment = {
    localId: crypto.randomUUID(),
    serverId: null,
    orderId: order.localId,
    restaurantId: order.restaurantId,
    deviceId: order.deviceId,
    method,
    // The cashier holds the cash, or saw the card machine or bank confirm it.
    status: isConfirmed ? "CONFIRMED" : "PENDING",
    amountMinor: order.totalMinor,
    tenderedMinor: isCash ? tenderedMinor : order.totalMinor,
    changeMinor: isCash ? tenderedMinor - order.totalMinor : 0,
    cashierId: cashier.id,
    cashierName: cashier.name,
    drawerId: (await takeDrawer(db, terminal, cashier, now)).localId,
    syncStatus: "PENDING",
    createdAt: now,
    updatedAt: now,
  };
  await db.payments.add(payment);
  await db.orders.update(order.localId, {
    status: isConfirmed ? "PAID" : "AWAITING_PAYMENT",
    updatedAt: now,
  });
  await enqueue(db, payment, now, {
    type: "PAYMENT_SAVED",
    payload: { payment },
  });
  return payment;
}

type ContentOf<Type extends LocalOperation["type"]> = Pick<
  Extract<LocalOperation, { type: Type }>,
  "type" | "payload"
>;
type OperationContent =
  | ContentOf<"ORDER_SAVED">
  | ContentOf<"PAYMENT_SAVED">
  | ContentOf<"DRAWER_SAVED">;

/** Returns the new operation's ID. */
export const enqueue = async (
  db: PosDatabase,
  { orderId, deviceId }: { orderId: string; deviceId: string },
  now: number,
  content: OperationContent,
) => {
  const operationId = crypto.randomUUID();
  await db.syncQueue.add({
    operationId,
    orderId,
    deviceId,
    status: "PENDING",
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
    createdAt: now,
    updatedAt: now,
    ...content,
  });
  return operationId;
};
