import { checkServer, noteAnswer } from "@/lib/connection/status";
import type {
  LocalCategory,
  LocalInventoryLevel,
  LocalOpenTable,
  LocalProduct,
  LocalSettings,
  LocalStaffMember,
  LocalTable,
} from "@/lib/db/pos-db";

const REQUEST_TIMEOUT_MS = 15_000;

type Deletable<T> = T & { isDeleted: boolean };

/** Response of GET /catalog/changes. */
export interface CatalogChanges {
  device: { id: string; name: string; number: number; lastOrderNumber: number };
  restaurant: { id: string; name: string };
  since: number;
  revision: number;
  isFullSnapshot: boolean;
  hasMore: boolean;
  categories: Deletable<LocalCategory>[];
  products: Deletable<LocalProduct>[];
  tables: Deletable<LocalTable>[];
  settings: Omit<LocalSettings, "id"> | null;
  inventoryLevels: Deletable<LocalInventoryLevel>[];
  staff: Deletable<LocalStaffMember>[];
  /** All of them, every time. */
  openTables: LocalOpenTable[];
  /** Card and transfer payments a manager settled, of any terminal. */
  settledPayments: {
    localId: string;
    status: "CONFIRMED" | "FAILED";
    reference: string | null;
  }[];
  /** Flagged sales a manager has looked at, of any terminal. */
  resolvedOperationIds: string[];
}

export interface RegisteredDevice {
  id: string;
  name: string;
  number: number;
  /** The highest order count the server has from this terminal. */
  lastOrderNumber: number;
  restaurant: { id: string; name: string };
}

/** The server answered with an error. Network failures throw other errors. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** True when the server could not be reached or could not answer for now. */
export function isUnreachable(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status >= 500 || error.status === 429;
  }
  // fetch reports connection failures as TypeError and timeouts as
  // TimeoutError. Anything else is a problem on this terminal.
  const isTimeout =
    error instanceof DOMException && error.name === "TimeoutError";
  return error instanceof TypeError || isTimeout;
}

/** Sends a request, and notes what it says about the connection. */
export async function request<T>(
  ...args: Parameters<typeof send>
): Promise<T> {
  try {
    const answer = await send<T>(...args);
    noteAnswer();
    return answer;
  } catch (error) {
    // A single failure does not prove that the server is gone.
    if (isUnreachable(error)) void checkServer();
    else if (error instanceof ApiError) noteAnswer();
    throw error;
  }
}

// Requests go to this site's own /api/v1, which next.config.ts forwards to the
// backend. The terminal's cookie is therefore never readable by page scripts.
async function send<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      // The browser describes a file upload itself.
      ...(!(init.body instanceof FormData) && {
        "Content-Type": "application/json",
      }),
      "X-HalalBite-Client": "pos",
      ...init.headers,
    },
  });
  const isJson = response.headers.get("content-type")?.includes("json");
  if (!response.ok) {
    const body = isJson ? await response.json().catch(() => null) : null;
    throw new ApiError(
      response.status,
      typeof body?.message === "string" ? body.message : response.statusText,
    );
  }
  if (response.status === 204) return undefined as T;
  // A Wi-Fi login page answers 200 with HTML. That is not our server.
  if (!isJson) throw new TypeError("The response did not come from the server");
  return response.json();
}

export const fetchCatalogChanges = (since: number) =>
  request<CatalogChanges>(`/catalog/changes?since=${since}`);

export interface ManagerSignIn {
  accessToken: string;
  user: { name: string; role: "OWNER" | "MANAGER" };
  restaurant: { id: string; name: string };
}

export const signInManager = (email: string, password: string) =>
  request<ManagerSignIn>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

/** Sets a new manager's password and PIN, with the code from the owner. */
export const activateManager = (details: {
  email: string;
  code: string;
  password: string;
  pin: string;
}) =>
  request<void>("/auth/activate", {
    method: "POST",
    body: JSON.stringify(details),
  });

export const asManager = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
});

export const registerDevice = (accessToken: string, name: string) =>
  request<RegisteredDevice>("/devices", {
    method: "POST",
    headers: asManager(accessToken),
    body: JSON.stringify({ name }),
  });

/** Connects with a code from the manager page instead of a password. */
export const connectDevice = (code: string, restaurantId?: string) =>
  request<RegisteredDevice>("/devices/connect", {
    method: "POST",
    body: JSON.stringify({ code, restaurantId }),
  });

/** The current PIN is what allows this, and only for its own person. */
export const updateOwnDetails = (
  staffId: string,
  details: { currentPin: string; name?: string; pin?: string },
) =>
  request<void>(`/own-details/${staffId}`, {
    method: "PATCH",
    body: JSON.stringify(details),
  });
