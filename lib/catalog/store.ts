import { UNSENT_STATUSES, type PosDatabase } from "@/lib/db/pos-db";
import { storeLevel } from "@/lib/inventory/stock";
import type { CatalogChanges, RegisteredDevice } from "./api";

const catalogTables = (db: PosDatabase) => [
  db.categories,
  db.products,
  db.restaurantTables,
  db.settings,
  db.inventoryLevels,
  db.staff,
  db.openTables,
];

const salesTables = (db: PosDatabase) => [
  db.session,
  db.orders,
  db.orderItems,
  db.payments,
  db.drawers,
  db.syncQueue,
  db.syncLog,
  db.inventoryMovements,
  db.printJobs,
  db.kitchenOrders,
  db.kitchenTickets,
];

/**
 * Stores a server response, completely or not at all.
 *
 * Returns false, changing nothing, when the response does not continue from
 * what is stored now. That happens when a slow response arrives after a newer
 * one, and applying it would put old prices back.
 */
export function applyCatalogChanges(
  db: PosDatabase,
  changes: CatalogChanges,
  now = Date.now(),
): Promise<boolean> {
  const tables = [
    ...catalogTables(db),
    db.terminal,
    db.orders,
    db.payments,
    db.syncQueue,
  ];
  return db.transaction("rw", tables, async () => {
    const terminal = await db.terminal.get("current");
    if (
      !terminal ||
      terminal.restaurantId !== changes.restaurant.id ||
      terminal.catalogRevision !== changes.since
    ) {
      return false;
    }

    if (changes.isFullSnapshot) {
      await Promise.all(catalogTables(db).map((table) => table.clear()));
    }
    const categories = splitDeleted(changes.categories);
    await db.categories.bulkDelete(categories.deletedIds);
    await db.categories.bulkPut(categories.records);

    const products = splitDeleted(changes.products);
    await db.products.bulkDelete(products.deletedIds);
    await db.products.bulkPut(products.records);

    const roomTables = splitDeleted(changes.tables);
    await db.restaurantTables.bulkDelete(roomTables.deletedIds);
    await db.restaurantTables.bulkPut(roomTables.records);

    const staff = splitDeleted(changes.staff);
    await db.staff.bulkDelete(staff.deletedIds);
    await db.staff.bulkPut(staff.records);

    for (const { isDeleted, ...level } of changes.inventoryLevels) {
      if (isDeleted) await db.inventoryLevels.delete(level.productId);
      else await storeLevel(db, level);
    }
    await db.openTables.clear();
    await db.openTables.bulkPut(changes.openTables);
    await applyDecisions(db, changes, now);
    if (changes.settings) {
      await db.settings.put({ id: "current", ...changes.settings });
    }

    await db.terminal.update("current", {
      deviceId: changes.device.id,
      deviceName: changes.device.name,
      deviceNumber: changes.device.number,
      lastOrderNumber: Math.max(
        terminal.lastOrderNumber,
        changes.device.lastOrderNumber,
      ),
      restaurantName: changes.restaurant.name,
      catalogRevision: changes.revision,
      hasFullCatalog: terminal.hasFullCatalog || !changes.hasMore,
      lastSyncedAt: now,
      isRevoked: false,
    });
    return true;
  });
}

/** Brings what managers decided to the sales on this terminal. */
async function applyDecisions(
  db: PosDatabase,
  { settledPayments, resolvedOperationIds }: CatalogChanges,
  now: number,
) {
  for (const { localId, status, reference } of settledPayments) {
    const payment = await db.payments.get(localId);
    // What the cashier recorded in the meantime stays. The server flags it.
    const isUncertain =
      payment?.status === "PENDING" ||
      payment?.status === "REQUIRES_RECONCILIATION";
    if (!isUncertain) continue;
    await db.payments.update(localId, {
      status,
      reference,
      syncStatus: "SYNCED",
      updatedAt: now,
    });
    const order = await db.orders.get(payment.orderId);
    if (order?.status === "AWAITING_PAYMENT") {
      await db.orders.update(order.localId, {
        status: status === "CONFIRMED" ? "PAID" : "OPEN",
        updatedAt: now,
      });
    }
  }
  await db.syncQueue
    .where("operationId")
    .anyOf(resolvedOperationIds)
    .filter((operation) => operation.status === "REQUIRES_RECONCILIATION")
    .modify({ status: "SYNCED", updatedAt: now });
}

function splitDeleted<T extends { id: string; isDeleted: boolean }>(rows: T[]) {
  return {
    deletedIds: rows.filter((row) => row.isDeleted).map((row) => row.id),
    records: rows.flatMap(({ isDeleted, ...record }) =>
      isDeleted ? [] : [record],
    ),
  };
}

/** The restaurant cannot be changed while sales wait to be sent to it. */
export class UnsentOrdersError extends Error {
  constructor() {
    super("This terminal still holds unsent orders for another restaurant");
    this.name = "UnsentOrdersError";
  }
}

/** The restaurant that sales on this terminal still have to be sent to. */
export async function findUnsentRestaurant(db: PosDatabase) {
  const terminal = await db.terminal.get("current");
  const unsent = await db.syncQueue.where("status").anyOf(UNSENT_STATUSES).count();
  return unsent > 0 ? terminal?.restaurantId : undefined;
}

/** Throws if connecting to this restaurant would strand unsent sales. */
export async function assertCanJoin(db: PosDatabase, restaurantId: string) {
  const unsentFor = await findUnsentRestaurant(db);
  if (unsentFor && unsentFor !== restaurantId) throw new UnsentOrdersError();
}

/**
 * Remembers the registration. When the restaurant changes, everything that
 * belongs to the previous one is removed, unless it has unsent sales.
 */
export function saveRegistration(db: PosDatabase, device: RegisteredDevice) {
  const tables = [...catalogTables(db), ...salesTables(db), db.terminal];
  return db.transaction("rw", tables, async () => {
    await assertCanJoin(db, device.restaurant.id);
    const previous = await db.terminal.get("current");
    const isSameRestaurant = previous?.restaurantId === device.restaurant.id;
    if (!isSameRestaurant) {
      await Promise.all(
        [...catalogTables(db), ...salesTables(db)].map((table) => table.clear()),
      );
    }
    await db.terminal.put({
      id: "current",
      deviceId: device.id,
      deviceName: device.name,
      deviceNumber: device.number,
      // The server knows better after this browser lost its data.
      lastOrderNumber: Math.max(
        previous?.lastOrderNumber ?? 0,
        device.lastOrderNumber,
      ),
      failedPins: 0,
      pinLockedUntil: 0,
      restaurantId: device.restaurant.id,
      restaurantName: device.restaurant.name,
      catalogRevision: isSameRestaurant ? previous.catalogRevision : 0,
      hasFullCatalog: isSameRestaurant && previous.hasFullCatalog,
      lastSyncedAt: isSameRestaurant ? previous.lastSyncedAt : null,
      lastSalesSyncAt: isSameRestaurant ? previous.lastSalesSyncAt : null,
      isRevoked: false,
    });
  });
}
