import { asManager, request, signInManager } from "@/lib/catalog/api";
import { WrongRestaurantError } from "@/lib/catalog/sync";
import type {
  TransactionFilter,
  TransactionPage,
} from "@/lib/transactions/transactions";
import type { DayReport } from "@/lib/reports/day-report";
import type { ReportRange, SalesReport } from "@/lib/reports/sales-report";
import type {
  LocalSettings,
  LocalStaffMember,
  PaymentMethod,
  PosDatabase,
} from "@/lib/db/pos-db";

export interface FlaggedSale {
  id: string;
  type: "ORDER_SAVED" | "PAYMENT_SAVED" | "DRAWER_SAVED";
  deviceId: string;
  orderNumber: string | null;
  issues: { code: string; message: string }[];
  message: string | null;
  status: "SYNCED" | "REQUIRES_RECONCILIATION" | "RESOLVED" | "REJECTED";
  createdAt: string;
}

export interface UncertainPayment {
  id: string;
  method: PaymentMethod;
  amountMinor: number;
  cashierName: string;
  paidAt: string;
  orderNumber: string;
  deviceName: string;
}

export interface TableConflict {
  id: string;
  tableName: string;
  orderNumbers: string[];
  status: "OPEN" | "RESOLVED";
  resolution: "PAID" | "MOVED" | "SHARED" | null;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  kind: "SALE" | "RESTOCK" | "WASTE" | "CORRECTION" | "COUNT";
  quantity: number;
  balanceAfter: number;
  orderNumber: string | null;
  deviceId: string | null;
  note: string | null;
  occurredAt: string;
}

export interface Device {
  id: string;
  name: string;
  number: number | null;
  isRevoked: boolean;
  lastSeenAt: string | null;
}

/** A terminal that was added and waits for someone to type its code. */
export interface DeviceInvite {
  id: string;
  name: string;
  expiresAt: string;
}

/** Someone who signs in with an email and a password. */
export interface ManagerAccount {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "MANAGER";
}

/** A manager who was added and has not chosen a password yet. */
export interface ManagerInvite {
  id: string;
  name: string;
  email: string;
  expiresAt: string;
}

/** The restaurant's day so far. */
export interface CurrentDay {
  /** Every drawer, open or counted. */
  x: DayReport;
  /** What a Z Report made now would hold: only counted drawers. */
  z: DayReport;
  nextNumber: number;
  lastMadeAt: number | null;
}

export interface ZReport {
  id: string;
  number: number;
  createdAt: number;
  createdByName: string;
  report: DayReport;
}

export type StaffMember = Pick<LocalStaffMember, "id" | "name" | "role">;

export interface MenuCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface MenuProduct {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  imageUrl: string | null;
  isAvailable: boolean;
}

export interface DiningTable {
  id: string;
  name: string;
  sortOrder: number;
  /** Guests at it have not paid yet, on any terminal. */
  hasOpenOrder: boolean;
}

export type ManagerSettings = Pick<
  LocalSettings,
  "receiptAddress" | "receiptPhone" | "receiptFooter" | "negativeStockPolicy"
> & { restaurantName: string };

/** The menu customers open with a link or a QR code. */
export interface MenuPage {
  /** The last part of its address. */
  slug: string;
  isPublished: boolean;
  note: string;
}

export type ProductInput = Omit<MenuProduct, "id">;

/** A photo takes longer to send than anything else. */
const UPLOAD_TIMEOUT_MS = 60_000;

export type StockChange =
  | { kind: "COUNT"; quantity: number }
  | { kind: "RESTOCK" | "WASTE" | "CORRECTION"; quantity: number };

/** What a manager can do. The access token lives only in this object. */
export function createManagerApi(
  accessToken: string,
  role: ManagerAccount["role"],
  restaurantName: string,
) {
  const headers = asManager(accessToken);
  const get = <T>(path: string) => request<T>(path, { headers });
  const send = <T = void>(method: string, path: string, body: object = {}) =>
    request<T>(path, { method, headers, body: JSON.stringify(body) });
  return {
    /** The server refuses the manager accounts to everyone else. */
    isOwner: role === "OWNER",
    /** When signing in. */
    restaurantName,
    flaggedSales: () =>
      get<FlaggedSale[]>("/sync/operations?status=REQUIRES_RECONCILIATION"),
    resolveSale: (id: string, note: string) =>
      send("POST", `/sync/operations/${id}/resolve`, note ? { note } : {}),
    uncertainPayments: () => get<UncertainPayment[]>("/payments/uncertain"),
    confirmPayment: (id: string, reference: string) =>
      send("POST", `/payments/${id}/settle`, {
        outcome: "CONFIRMED",
        reference,
      }),
    failPayment: (id: string) =>
      send("POST", `/payments/${id}/settle`, { outcome: "FAILED" }),
    tables: () => get<DiningTable[]>("/tables"),
    /** Adds all of them after the last table, or none. */
    addTables: (names: string[]) => send("POST", "/tables/batch", { names }),
    updateTable: (id: string, changes: { name?: string; sortOrder?: number }) =>
      send("PATCH", `/tables/${id}`, changes),
    deleteTable: (id: string) => send("DELETE", `/tables/${id}`),
    tableConflicts: () => get<TableConflict[]>("/table-conflicts"),
    shareTable: (id: string) => send("POST", `/table-conflicts/${id}/share`),
    stock: () =>
      get<{ productId: string; quantity: number }[]>("/inventory"),
    movements: (productId: string) =>
      get<StockMovement[]>(`/inventory/movements?productId=${productId}`),
    /** Repeating the same requestId never changes the stock twice. */
    changeStock: (productId: string, requestId: string, change: StockChange) =>
      change.kind === "COUNT"
        ? send("POST", `/inventory/${productId}/count`, {
            requestId,
            quantity: change.quantity,
          })
        : send("POST", `/inventory/${productId}/adjustments`, {
            requestId,
            ...change,
          }),
    categories: () => get<MenuCategory[]>("/categories"),
    addCategory: (category: Omit<MenuCategory, "id">) =>
      send("POST", "/categories", category),
    updateCategory: (id: string, changes: Partial<Omit<MenuCategory, "id">>) =>
      send("PATCH", `/categories/${id}`, changes),
    deleteCategory: (id: string) => send("DELETE", `/categories/${id}`),
    products: () => get<MenuProduct[]>("/products"),
    addProduct: (product: ProductInput) => send("POST", "/products", product),
    updateProduct: (id: string, changes: Partial<ProductInput>) =>
      send("PATCH", `/products/${id}`, changes),
    deleteProduct: (id: string) => send("DELETE", `/products/${id}`),
    menuPage: () => get<MenuPage>("/menu-page"),
    saveMenuPage: (page: MenuPage) => send("PUT", "/menu-page", page),
    uploadPhoto: (photo: Blob) => {
      const body = new FormData();
      body.append("file", photo, "photo.jpg");
      return request<{ url: string }>(
        "/upload/menu-image",
        { method: "POST", headers, body },
        UPLOAD_TIMEOUT_MS,
      );
    },
    salesReport: ({ from, to, days }: ReportRange) =>
      get<SalesReport>(`/reports/sales?from=${from}&to=${to}&days=${days}`),
    currentDay: () => get<CurrentDay>("/reports/day"),
    /** Newest first. Pass the last number seen to continue. */
    zReports: (before?: number) =>
      get<{ reports: ZReport[]; hasMore: boolean }>(
        `/z-reports${before ? `?before=${before}` : ""}`,
      ),
    /** Repeating the same requestId never makes a second report. */
    makeZReport: (requestId: string, drawerIds: string[]) =>
      send<ZReport>("POST", "/z-reports", { requestId, drawerIds }),
    countDrawer: (
      id: string,
      count: { openingMinor: number; countedMinor: number; note: string },
    ) => send("POST", `/drawers/${id}/count`, count),
    /** Newest first. Pass the cursor of the previous page to continue. */
    transactions: (
      { from, to }: Pick<ReportRange, "from" | "to">,
      { method, outcome, search }: TransactionFilter,
      cursor?: string,
    ) => {
      const query = new URLSearchParams({ from: `${from}`, to: `${to}` });
      if (method) query.set("method", method);
      if (outcome) query.set("outcome", outcome);
      if (search.trim()) query.set("search", search.trim());
      if (cursor) query.set("cursor", cursor);
      return get<TransactionPage>(`/payments?${query}`);
    },
    devices: () => get<Device[]>("/devices"),
    renameDevice: (id: string, name: string) =>
      send("PATCH", `/devices/${id}`, { name }),
    deleteDevice: (id: string) => send("DELETE", `/devices/${id}`),
    deviceInvites: () => get<DeviceInvite[]>("/devices/invites"),
    /** The answer is the only time the code can be seen. */
    addDevice: (name: string) =>
      send<DeviceInvite & { code: string }>("POST", "/devices/invites", {
        name,
      }),
    renewDeviceCode: (id: string) =>
      send<DeviceInvite & { code: string }>(
        "POST",
        `/devices/invites/${id}/code`,
      ),
    deleteDeviceInvite: (id: string) =>
      send("DELETE", `/devices/invites/${id}`),
    managers: () => get<ManagerAccount[]>("/managers"),
    removeManager: (id: string) => send("DELETE", `/managers/${id}`),
    managerInvites: () => get<ManagerInvite[]>("/managers/invites"),
    /** The answer is the only time the code can be seen. */
    addManager: (name: string, email: string) =>
      send<ManagerInvite & { code: string }>("POST", "/managers/invites", {
        name,
        email,
      }),
    renewManagerCode: (id: string) =>
      send<ManagerInvite & { code: string }>(
        "POST",
        `/managers/invites/${id}/code`,
      ),
    deleteManagerInvite: (id: string) =>
      send("DELETE", `/managers/invites/${id}`),
    /** The PIN of the person who is signed in here. */
    myPin: () => get<{ hasPin: boolean }>("/my-pin"),
    setMyPin: (pin: string) => send("PUT", "/my-pin", { pin }),
    staff: () => get<StaffMember[]>("/staff"),
    addCashier: (name: string, pin: string) =>
      send("POST", "/staff", { name, pin, role: "CASHIER" }),
    updateStaff: (id: string, changes: { name?: string; pin?: string }) =>
      send("PATCH", `/staff/${id}`, changes),
    deleteStaff: (id: string) => send("DELETE", `/staff/${id}`),
    deviceHistory: (deviceId: string) =>
      get<FlaggedSale[]>(`/sync/operations?deviceId=${deviceId}`),
    settings: () => get<ManagerSettings>("/settings"),
    saveSettings: (settings: ManagerSettings) =>
      send("PATCH", "/settings", settings),
  };
}

export type ManagerApi = ReturnType<typeof createManagerApi>;

/**
 * Signs in on any device. A connected terminal only accepts the managers of its
 * own restaurant; anywhere else it is the restaurant of whoever signs in. The
 * server decides what they may see and do, and this never connects a terminal.
 */
export async function openManagerSession(
  db: PosDatabase,
  email: string,
  password: string,
): Promise<ManagerApi> {
  const { accessToken, user, restaurant } = await signInManager(
    email,
    password,
  );
  const terminal = await db.terminal.get("current");
  if (terminal && terminal.restaurantId !== restaurant.id) {
    throw new WrongRestaurantError();
  }
  return createManagerApi(accessToken, user.role, restaurant.name);
}
