import type {
  LocalKitchenOrder,
  LocalKitchenTicket,
  PosDatabase,
} from "@/lib/db/pos-db";
import type { KitchenAnswer, SendKitchenChanges } from "./api";

/** As long as the server reports them. Unpaid orders are always shown. */
const SHOWN_FOR_MS = 24 * 60 * 60 * 1000;
const MAX_CHANGES = 50;

export interface KitchenItem {
  id: string;
  name: string;
  /** What is still to be made, or the whole amount once it is plated. */
  quantity: number;
  /** Null when the product is no longer on the menu. */
  category: string | null;
  isReady: boolean;
  /** Made before the order was enlarged. */
  madeBefore: number;
}

export interface KitchenTicket {
  orderId: string;
  order: LocalKitchenOrder;
  status: "queued" | "cooking" | "completed";
  /** It was finished, and then something was added. */
  isReopened: boolean;
  waitingSince: number;
  items: KitchenItem[];
}

/** Every order the kitchen needs, from what is stored here. Oldest first. */
export async function readKitchen(
  db: PosDatabase,
  now = Date.now(),
): Promise<KitchenTicket[] | "not-connected"> {
  const terminal = await db.terminal.get("current");
  if (!terminal) return "not-connected";
  const since = now - SHOWN_FOR_MS;

  // This terminal's own orders are newer here than on the server.
  const recent = await db.orders.where("createdAt").aboveOrEqual(since).toArray();
  const unpaid = await db.orders
    .where("status")
    .anyOf("OPEN", "AWAITING_PAYMENT")
    .toArray();
  const own = [
    ...new Map([...recent, ...unpaid].map((o) => [o.localId, o])).values(),
  ];
  const items = await db.orderItems
    .where("orderId")
    .anyOf(own.map((order) => order.localId))
    .sortBy("position");
  const itemsByOrder = Map.groupBy(items, (item) => item.orderId);
  const reported = await db.kitchenOrders.toArray();
  const isOwn = await db.orders.bulkGet(reported.map((o) => o.orderId));
  const orders: LocalKitchenOrder[] = [
    ...own.map((order) => ({
      orderId: order.localId,
      number: order.number,
      type: order.type,
      tableName: order.tableName,
      customerName: order.customerName,
      cashierName: order.cashierName,
      deviceName: terminal.deviceName,
      version: order.version,
      placedAt: order.createdAt,
      items: itemsByOrder.get(order.localId) ?? [],
    })),
    ...reported.filter((_, index) => !isOwn[index]),
  ];

  const tickets = await db.kitchenTickets.bulkGet(orders.map((o) => o.orderId));
  const categories = await db.categories.toArray();
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const products = await db.products.toArray();
  const categoryOf = new Map(
    products.map(({ id, categoryId }) => [id, names.get(categoryId) ?? null]),
  );
  return orders
    .map((order, index) => describe(order, tickets[index], categoryOf))
    .sort((a, b) => a.order.placedAt - b.order.placedAt);
}

function describe(
  order: LocalKitchenOrder,
  ticket: LocalKitchenTicket | undefined,
  categoryOf: Map<string, string | null>,
): KitchenTicket {
  const plated = new Map(ticket?.plated.map((p) => [p.localId, p.quantity]));
  const items = order.items.map(({ localId, productId, name, quantity }) => {
    const made = plated.get(localId) ?? 0;
    const isReady = made >= quantity;
    return {
      id: localId,
      name,
      quantity: isReady ? quantity : quantity - made,
      category: categoryOf.get(productId) ?? null,
      isReady,
      madeBefore: isReady ? 0 : made,
    };
  });
  const isDone = ticket?.status === "DONE";
  const isReopened = isDone && items.some((item) => !item.isReady);
  return {
    orderId: order.orderId,
    order,
    status:
      isDone && !isReopened
        ? "completed"
        : ticket?.status === "COOKING"
          ? "cooking"
          : "queued",
    isReopened,
    waitingSince: (isReopened && ticket.doneAt) || order.placedAt,
    items,
  };
}

/** Saves a step on this device. It is sent afterwards, whenever possible. */
function change(
  db: PosDatabase,
  orderId: string,
  step: (ticket: LocalKitchenTicket) => Partial<LocalKitchenTicket>,
): Promise<void> {
  return db.transaction("rw", db.kitchenTickets, async () => {
    const ticket = (await db.kitchenTickets.get(orderId)) ?? {
      orderId,
      status: "QUEUED",
      plated: [],
      startedAt: null,
      doneAt: null,
      version: 0,
      unsentChangeId: null,
    };
    await db.kitchenTickets.put({
      ...ticket,
      ...step(ticket),
      unsentChangeId: crypto.randomUUID(),
    });
  });
}

export const startCooking = (
  db: PosDatabase,
  orderId: string,
  now = Date.now(),
) =>
  change(db, orderId, () => ({
    status: "COOKING",
    startedAt: now,
    doneAt: null,
  }));

/** Finishes exactly what the screen showed, not what was added meanwhile. */
export const finishTicket = (
  db: PosDatabase,
  { orderId, order }: KitchenTicket,
  now = Date.now(),
) =>
  change(db, orderId, () => ({
    status: "DONE",
    doneAt: now,
    plated: order.items.map(({ localId, quantity }) => ({ localId, quantity })),
  }));

export const recallTicket = (db: PosDatabase, orderId: string) =>
  change(db, orderId, () => ({ status: "COOKING", doneAt: null, plated: [] }));

export const togglePlated = (
  db: PosDatabase,
  { orderId, order }: KitchenTicket,
  item: KitchenItem,
) =>
  change(db, orderId, ({ plated }) => {
    const others = plated.filter((p) => p.localId !== item.id);
    const quantity = order.items.find((i) => i.localId === item.id)?.quantity;
    return {
      plated:
        item.isReady || !quantity
          ? others
          : [...others, { localId: item.id, quantity }],
    };
  });

export const readUnsent = (db: PosDatabase) =>
  db.kitchenTickets.filter((t) => t.unsentChangeId !== null).toArray();

/** Sends the steps taken here and stores what all terminals have. */
export async function exchangeKitchen(
  db: PosDatabase,
  send: SendKitchenChanges,
): Promise<void> {
  const terminal = await db.terminal.get("current");
  if (!terminal) return;
  const changes = await readUnsent(db);
  for (let start = 0; start === 0 || start < changes.length; start += MAX_CHANGES) {
    const batch = changes.slice(start, start + MAX_CHANGES);
    const answer = await send(batch);
    await storeAnswer(db, terminal.restaurantId, batch, answer);
  }
}

function storeAnswer(
  db: PosDatabase,
  restaurantId: string,
  sent: LocalKitchenTicket[],
  { orders }: KitchenAnswer,
) {
  const sentIds = new Map(sent.map((t) => [t.orderId, t.unsentChangeId]));
  const tables = [db.terminal, db.orders, db.kitchenOrders, db.kitchenTickets];
  return db.transaction("rw", tables, async () => {
    // The device may have been connected to another restaurant meanwhile.
    const terminal = await db.terminal.get("current");
    if (terminal?.restaurantId !== restaurantId) return;

    await db.kitchenOrders.clear();
    for (const { ticket, ...order } of orders) {
      await db.kitchenOrders.put(order);
      const { orderId } = order;
      const local = await db.kitchenTickets.get(orderId);
      const isNewer =
        local?.unsentChangeId && local.unsentChangeId !== sentIds.get(orderId);
      if (isNewer) {
        // Changed here while the request was on its way. An earlier step that
        // was in it has arrived, so the next one continues from there.
        if (ticket && sentIds.has(orderId)) {
          await db.kitchenTickets.update(orderId, { version: ticket.version });
        }
      } else if (ticket) {
        await db.kitchenTickets.put({ ...ticket, orderId, unsentChangeId: null });
      }
      // Without a ticket the server does not have the order yet, or nobody
      // touched it. A step taken here stays and is sent again.
    }

    // Forget other terminals' old tickets. The dashboard uses this one's.
    const shown = new Set(orders.map((order) => order.orderId));
    for (const { orderId, unsentChangeId } of await db.kitchenTickets.toArray()) {
      if (unsentChangeId || shown.has(orderId)) continue;
      if (!(await db.orders.get(orderId))) await db.kitchenTickets.delete(orderId);
    }
  });
}
