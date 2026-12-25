import Dexie, { type EntityTable } from "dexie";
import { movementsFor } from "@/lib/inventory/movements";

/**
 * The terminal's own database. It survives refreshes, restarts and app
 * updates, and is separate on every terminal.
 *
 * To change the schema, add a new `version()` below the existing ones. Never
 * edit or remove a released version: terminals upgrade step by step from
 * whichever version they have.
 */

export interface LocalCategory {
  id: string;
  name: string;
  sortOrder: number;
  revision: number;
}

export interface LocalProduct {
  id: string;
  categoryId: string;
  name: string;
  /** Missing on products stored before descriptions were added. */
  description?: string | null;
  /** Price in the smallest currency unit (kobo). */
  priceMinor: number;
  imageUrl: string | null;
  isAvailable: boolean;
  revision: number;
}

export interface LocalTable {
  id: string;
  name: string;
  sortOrder: number;
  revision: number;
}

export interface LocalSettings {
  id: "current";
  currency: string;
  /** Rates are in basis points: 750 is 7.5%. */
  taxRateBps: number;
  pricesIncludeTax: boolean;
  maxDiscountBps: number;
  negativeStockPolicy: "ALLOW" | "WARN" | "BLOCK";
  receiptAddress: string;
  receiptPhone: string;
  receiptFooter: string;
  revision: number;
}

/** Stock as last reported by the server. Untracked products have no record. */
export interface LocalInventoryLevel {
  productId: string;
  quantity: number;
  revision: number;
}

/** Someone who can sign in on this terminal with a PIN. */
export interface LocalStaffMember {
  id: string;
  name: string;
  role: "MANAGER" | "CASHIER";
  /** See lib/session/pin.ts. */
  pinHash: string;
  revision: number;
}

/** The cashier who is signed in now. */
export interface LocalSession {
  id: "current";
  staffId: string;
  startedAt: number;
  lastActiveAt: number;
}

export type SyncStatus =
  | "PENDING"
  | "PROCESSING"
  | "SYNCED"
  | "FAILED"
  | "REQUIRES_RECONCILIATION";

/**
 * Operations the server has not accepted. REQUIRES_RECONCILIATION is not one of
 * them: the server has the sale, and a manager should look at it there.
 */
export const UNSENT_STATUSES: SyncStatus[] = ["PENDING", "PROCESSING", "FAILED"];

export type OrderType = "Quick Sales" | "Dine In" | "Take Away" | "Delivery";

/** Amounts are in the smallest currency unit (kobo). */
export interface LocalOrder {
  /** Made on this terminal; the same order always has the same ID. */
  localId: string;
  serverId: string | null;
  restaurantId: string;
  deviceId: string;
  /** Shown to people: the terminal's number, then its count, such as 2-15. */
  number: string;
  type: OrderType;
  tableId: string | null;
  tableName: string | null;
  customerName: string;
  customerPhone: string;
  /**
   * AWAITING_PAYMENT: a card or transfer payment was started, and nothing has
   * confirmed that the money arrived.
   */
  status: "OPEN" | "AWAITING_PAYMENT" | "PAID";
  currency: string;
  /** The rates this order was made with. Later changes do not affect it. */
  taxRateBps: number;
  pricesIncludeTax: boolean;
  discountBps: number;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  /** The menu that was stored when the order was started. */
  catalogRevision: number;
  cashierId: string;
  cashierName: string;
  /** Goes up with every change, so two windows cannot overwrite each other. */
  version: number;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface LocalOrderItem {
  localId: string;
  orderId: string;
  productId: string;
  /** Position on the ticket. */
  position: number;
  name: string;
  unitPriceMinor: number;
  quantity: number;
}

export type PaymentMethod = "CASH" | "CARD" | "POS_TERMINAL" | "TRANSFER";

export interface LocalPayment {
  localId: string;
  serverId: string | null;
  orderId: string;
  restaurantId: string;
  deviceId: string;
  method: PaymentMethod;
  status: "PENDING" | "CONFIRMED" | "FAILED" | "REQUIRES_RECONCILIATION";
  /** What the payment covers. */
  amountMinor: number;
  /** What the customer handed over. */
  tenderedMinor: number;
  changeMinor: number;
  /** The provider's transaction number, when a manager confirmed it by hand. */
  reference?: string | null;
  cashierId: string;
  cashierName: string;
  /** The cash drawer it belongs to. Missing on payments from before those. */
  drawerId?: string | null;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

/**
 * The cash one cashier answers for on this terminal, from their first sale (or
 * the start they entered) until it is counted. A counted drawer never changes.
 */
export interface LocalDrawer {
  localId: string;
  restaurantId: string;
  deviceId: string;
  cashierId: string;
  cashierName: string;
  status: "OPEN" | "CLOSED";
  openedAt: number;
  /** The cash in it at the start. Null until someone enters it. */
  openingMinor: number | null;
  closed: {
    at: number;
    countedMinor: number;
    /** The start and the cash sales. */
    expectedMinor: number;
    countedById: string;
    countedByName: string;
    note: string;
  } | null;
  version: number;
  updatedAt: number;
}

/**
 * A change the server has to be told about. It holds a full copy of what was
 * saved, so it still says what happened after the order changes again.
 */
export type LocalOperation = {
  /** Assigned in the order the changes were made. */
  sequence: number;
  /** Lets the server recognise an operation it has already carried out. */
  operationId: string;
  /** What it is about: an order, or a cash drawer. */
  orderId: string;
  deviceId: string;
  status: SyncStatus;
  attempts: number;
  /** Not sent again before this time. */
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
} & (
  | {
      type: "ORDER_SAVED";
      payload: { order: LocalOrder; items: LocalOrderItem[] };
    }
  | { type: "PAYMENT_SAVED"; payload: { payment: LocalPayment } }
  | { type: "DRAWER_SAVED"; payload: { drawer: LocalDrawer } }
);

/**
 * Stock that an order saved here takes, or gives back when it is changed. The
 * server works out its own movements from the order; these only show the effect
 * until it has.
 */
export interface LocalInventoryMovement {
  localId: string;
  productId: string;
  orderId: string;
  orderNumber: string;
  deviceId: string;
  /** The ORDER_SAVED operation that tells the server about it. */
  operationId: string;
  /** Negative when stock goes down. */
  quantity: number;
  /** SYNCED once the stored level includes it. */
  syncStatus: "PENDING" | "SYNCED";
  createdAt: number;
}

/**
 * One attempt to print. It says nothing about the order or its payment, which
 * are stored before anything is printed.
 */
export interface LocalPrintJob {
  id: number;
  orderId: string;
  orderNumber: string;
  kind: "RECEIPT" | "KITCHEN";
  /**
   * A browser cannot tell whether paper came out. SENT: handed to the printer.
   * PRINTED and FAILED: what the cashier said. PRINTING: interrupted.
   */
  status: "PRINTING" | "SENT" | "PRINTED" | "FAILED";
  createdAt: number;
  updatedAt: number;
}

/** An unpaid order on a table, on any terminal, as last reported. */
export interface LocalOpenTable {
  orderId: string;
  orderNumber: string;
  tableId: string;
  deviceName: string;
  totalMinor: number;
  itemCount: number;
  placedAt: number;
}

/** An order as the kitchen sees it, on any terminal, as last reported. */
export interface LocalKitchenOrder {
  orderId: string;
  number: string;
  type: OrderType;
  tableName: string | null;
  customerName: string;
  cashierName: string;
  deviceName: string;
  version: number;
  placedAt: number;
  items: Pick<LocalOrderItem, "localId" | "productId" | "name" | "quantity">[];
}

/**
 * How far the kitchen is with an order. Kept apart from the order: nothing in
 * the kitchen can change a sale.
 */
export interface LocalKitchenTicket {
  orderId: string;
  status: "QUEUED" | "COOKING" | "DONE";
  /** How many of each item were made, so that later additions stand out. */
  plated: { localId: string; quantity: number }[];
  startedAt: number | null;
  doneAt: number | null;
  /** The server's version that this continues from; 0 if it has none. */
  version: number;
  /** Set when the server still has to be told. New for every change. */
  unsentChangeId: string | null;
}

/** This terminal's registration. It holds no secrets. */
export interface LocalTerminal {
  id: "current";
  deviceId: string;
  deviceName: string;
  /** Null on a terminal that has not synced since numbers were added. */
  deviceNumber: number | null;
  /** The count in this terminal's newest order number. */
  lastOrderNumber: number;
  /** Wrong PINs in a row, and until when sign-in is blocked. */
  failedPins: number;
  pinLockedUntil: number;
  restaurantId: string;
  restaurantName: string;
  /** The newest catalog change this terminal has stored. */
  catalogRevision: number;
  /** True once a whole catalog has been stored. */
  hasFullCatalog: boolean;
  lastSyncedAt: number | null;
  /** When the server last accepted sales from here. */
  lastSalesSyncAt: number | null;
  /** The server no longer accepts this terminal. */
  isRevoked: boolean;
}

/** What happened when sales were sent. Only the newest entries are kept. */
export interface LocalSyncLogEntry {
  id: number;
  at: number;
  result: SalesSyncResult;
  sentCount: number;
  failedCount: number;
  message: string | null;
}

export type SalesSyncResult =
  | "synced"
  /** The server refused some sales, or wants to receive them again later. */
  | "incomplete"
  | "not-registered"
  | "revoked"
  | "offline"
  | "error";

export class PosDatabase extends Dexie {
  categories!: EntityTable<LocalCategory, "id">;
  products!: EntityTable<LocalProduct, "id">;
  restaurantTables!: EntityTable<LocalTable, "id">;
  settings!: EntityTable<LocalSettings, "id">;
  inventoryLevels!: EntityTable<LocalInventoryLevel, "productId">;
  terminal!: EntityTable<LocalTerminal, "id">;
  staff!: EntityTable<LocalStaffMember, "id">;
  session!: EntityTable<LocalSession, "id">;
  orders!: EntityTable<LocalOrder, "localId">;
  orderItems!: EntityTable<LocalOrderItem, "localId">;
  payments!: EntityTable<LocalPayment, "localId">;
  drawers!: EntityTable<LocalDrawer, "localId">;
  syncQueue!: EntityTable<LocalOperation, "sequence">;
  syncLog!: EntityTable<LocalSyncLogEntry, "id">;
  inventoryMovements!: EntityTable<LocalInventoryMovement, "localId">;
  openTables!: EntityTable<LocalOpenTable, "orderId">;
  printJobs!: EntityTable<LocalPrintJob, "id">;
  kitchenOrders!: EntityTable<LocalKitchenOrder, "orderId">;
  kitchenTickets!: EntityTable<LocalKitchenTicket, "orderId">;

  constructor(name = "halalbite-pos") {
    // "strict" waits until a sale is on the disk before saying it is saved.
    // The default can lose the last moments when the power goes out.
    super(name, { chromeTransactionDurability: "strict" });
    this.version(1).stores({
      categories: "id",
      products: "id, categoryId",
      restaurantTables: "id",
      settings: "id",
      inventoryLevels: "productId",
      terminal: "id",
    });
    this.version(2)
      .stores({
        staff: "id",
        session: "id",
        orders: "localId, status, tableId, createdAt, syncStatus",
        orderItems: "localId, orderId",
        payments: "localId, orderId, syncStatus",
        syncQueue: "++sequence, &operationId, orderId, status",
      })
      .upgrade((tx) =>
        tx.table("terminal").toCollection().modify({
          deviceNumber: null,
          lastOrderNumber: 0,
          failedPins: 0,
          pinLockedUntil: 0,
        }),
      );
    this.version(3)
      .stores({ syncLog: "++id" })
      .upgrade(async (tx) => {
        await tx.table("terminal").toCollection().modify({ lastSalesSyncAt: null });
        await tx.table("syncQueue").toCollection().modify({ nextAttemptAt: 0 });
      });
    this.version(4)
      .stores({
        inventoryMovements: "localId, operationId, productId, orderId, syncStatus",
        openTables: "orderId, tableId",
      })
      .upgrade(async (tx) => {
        // Sales that were waiting before the upgrade also take stock.
        const itemsByOrder = new Map<string, LocalOrderItem[]>();
        const operations: LocalOperation[] = await tx
          .table("syncQueue")
          .orderBy("sequence")
          .toArray();
        for (const operation of operations) {
          if (operation.type !== "ORDER_SAVED") continue;
          const { order, items } = operation.payload;
          const previous = itemsByOrder.get(order.localId) ?? [];
          itemsByOrder.set(order.localId, items);
          if (!UNSENT_STATUSES.includes(operation.status)) continue;
          await tx
            .table("inventoryMovements")
            .bulkAdd(
              movementsFor(order, previous, items, operation.operationId, order.updatedAt),
            );
        }
      });
    this.version(5).stores({ printJobs: "++id, orderId" });
    this.version(6).stores({ kitchenOrders: "orderId", kitchenTickets: "orderId" });
    this.version(7).stores({ payments: "localId, orderId, syncStatus, createdAt" });
    this.version(8).stores({
      payments: "localId, orderId, syncStatus, createdAt, drawerId",
      drawers: "localId, status",
    });
  }
}

export const db = new PosDatabase();
