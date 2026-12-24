import { ApiError, isUnreachable } from "@/lib/catalog/api";
import { db } from "@/lib/db/pos-db";
import { sendKitchenChanges } from "./api";
import { exchangeKitchen, readUnsent } from "./store";

const LOCK_NAME = "halalbite-kitchen";

export type KitchenSyncResult =
  | "synced"
  | "not-registered"
  | "revoked"
  | "offline"
  | "error";

let current: Promise<KitchenSyncResult> | null = null;

/** Never throws. Calls made while one is running share it. */
export function syncKitchen(): Promise<KitchenSyncResult> {
  current ??= run().finally(() => {
    current = null;
  });
  return current;
}

async function run(): Promise<KitchenSyncResult> {
  try {
    const terminal = await db.terminal.get("current");
    if (!terminal) return "not-registered";
    if (terminal.isRevoked) return "revoked";
    const work = () => exchangeKitchen(db, sendKitchenChanges);
    await (navigator.locks ? navigator.locks.request(LOCK_NAME, work) : work());
    return "synced";
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await db.terminal.update("current", { isRevoked: true });
      return "revoked";
    }
    if (isUnreachable(error)) return "offline";
    console.error("Kitchen tickets could not be updated:", error);
    return "error";
  }
}

/** For the other screens: only finishes what the kitchen screen left. */
export async function sendLeftovers(): Promise<void> {
  try {
    if ((await readUnsent(db)).length > 0) await syncKitchen();
  } catch (error) {
    console.error("Kitchen tickets are not readable:", error);
  }
}
