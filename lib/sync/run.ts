import { db, type SalesSyncResult } from "@/lib/db/pos-db";
import { sendOperations } from "./api";
import { retryFailedSales, sendWaitingSales, skipDelays } from "./engine";

const LOCK_NAME = "halalbite-sales";

let current: Promise<SalesSyncResult> | null = null;
let next: Promise<SalesSyncResult> | null = null;

/**
 * Sends waiting sales. Never throws. Calls made while one is running share a
 * single run after it, which includes whatever was saved in between.
 */
export function syncSales(): Promise<SalesSyncResult> {
  if (!current) return (current = run());
  next ??= current.then(() => {
    next = null;
    return (current = run());
  });
  return next;
}

async function run(): Promise<SalesSyncResult> {
  const work = () => sendWaitingSales(db, sendOperations);
  try {
    // One window at a time. The browser frees the lock when a window closes or
    // crashes. Without locks, the server still ignores what it already has.
    return await (navigator.locks
      ? navigator.locks.request(LOCK_NAME, work)
      : work());
  } catch (error) {
    console.error("Sales could not be sent:", error);
    return "error";
  } finally {
    current = null;
  }
}

/** For the retry button: also sends what the server refused before. */
export async function retrySales(): Promise<SalesSyncResult> {
  try {
    await retryFailedSales(db);
    await skipDelays(db);
  } catch (error) {
    console.error("Sales could not be prepared for sending:", error);
    return "error";
  }
  return syncSales();
}
