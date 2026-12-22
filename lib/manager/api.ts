import { asManager, request, signInManager } from "@/lib/catalog/api";
import { WrongRestaurantError } from "@/lib/catalog/sync";
import type { PosDatabase, PaymentMethod, LocalSettings } from "@/lib/db/pos-db";

export interface FlaggedSale {
  id: string;
  type: "ORDER_SAVED" | "PAYMENT_SAVED";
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

export type StockChange =
  | { kind: "COUNT"; quantity: number }
  | { kind: "RESTOCK" | "WASTE" | "CORRECTION"; quantity: number };

/** What a manager can do. The access token lives only in this object. */
export function createManagerApi(accessToken: string) {
  const headers = asManager(accessToken);
  const get = <T>(path: string) => request<T>(path, { headers });
  const send = <T = void>(method: string, path: string, body: object = {}) =>
    request<T>(path, { method, headers, body: JSON.stringify(body) });
  return {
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
    devices: () => get<Device[]>("/devices"),
    deviceHistory: (deviceId: string) =>
      get<FlaggedSale[]>(`/sync/operations?deviceId=${deviceId}`),
    saveSettings: (
      settings: Partial<Omit<LocalSettings, "id" | "revision">>,
    ) => send("PATCH", "/settings", settings),
  };
}

export type ManagerApi = ReturnType<typeof createManagerApi>;

/** Signs in for this restaurant only. */
export async function openManagerSession(
  db: PosDatabase,
  email: string,
  password: string,
): Promise<ManagerApi> {
  const { accessToken, restaurant } = await signInManager(email, password);
  const terminal = await db.terminal.get("current");
  if (terminal?.restaurantId !== restaurant.id) throw new WrongRestaurantError();
  return createManagerApi(accessToken);
}
