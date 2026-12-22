import { db } from "@/lib/db/pos-db";
import {
  ApiError,
  createStaffMember,
  fetchCatalogChanges,
  isUnreachable,
  registerDevice,
  signInManager,
} from "./api";
import { syncProductImages } from "./images";
import { applyCatalogChanges, assertCanJoin, saveRegistration } from "./store";

const LOCK_NAME = "halalbite-catalog";
const MAX_ROUNDS = 20;

export type CatalogSyncResult =
  | "synced"
  | "not-registered"
  | "revoked"
  | "offline"
  | "error";

/** Only one window at a time talks to the server about the catalog. */
function withCatalogLock<T>(work: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return work();
  return navigator.locks.request(LOCK_NAME, work) as Promise<T>;
}

/** Brings the stored catalog up to date. Never throws. */
export async function syncCatalog(): Promise<CatalogSyncResult> {
  try {
    return await withCatalogLock(async () => {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const terminal = await db.terminal.get("current");
        if (!terminal) return "not-registered";

        const changes = await fetchCatalogChanges(terminal.catalogRevision);
        const isApplied = await applyCatalogChanges(db, changes);
        if (isApplied && !changes.hasMore) {
          void syncProductImages(db).catch(() => {});
          return "synced";
        }
      }
      return "error";
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // The stored menu stays: the restaurant may be in the middle of service.
      await db.terminal.update("current", { isRevoked: true });
      return "revoked";
    }
    if (isUnreachable(error)) return "offline";
    console.error("Menu update failed:", error);
    return "error";
  }
}

/** Signs in a manager once and connects this browser to their restaurant. */
export async function registerTerminal(input: {
  email: string;
  password: string;
  deviceName: string;
}): Promise<CatalogSyncResult> {
  await withCatalogLock(async () => {
    // The access token is used here and forgotten.
    const { accessToken, restaurant } = await signInManager(
      input.email,
      input.password,
    );
    await assertCanJoin(db, restaurant.id);
    await saveRegistration(
      db,
      await registerDevice(accessToken, input.deviceName),
    );
  });
  return syncCatalog();
}

/** A manager signs in once to add someone who can use the terminals. */
export async function addStaffMember(input: {
  email: string;
  password: string;
  name: string;
  pin: string;
}): Promise<CatalogSyncResult> {
  const { accessToken, restaurant } = await signInManager(
    input.email,
    input.password,
  );
  const terminal = await db.terminal.get("current");
  if (terminal?.restaurantId !== restaurant.id) throw new WrongRestaurantError();
  await createStaffMember(accessToken, {
    name: input.name,
    pin: input.pin,
    role: "CASHIER",
  });
  return syncCatalog();
}

export class WrongRestaurantError extends Error {
  constructor() {
    super("This manager belongs to another restaurant");
    this.name = "WrongRestaurantError";
  }
}
