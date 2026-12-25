"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSalesSync } from "@/lib/sync/hooks";
import { getServerState, subscribeToServer } from "./status";
import { checkStorage } from "./storage";

const STORAGE_CHECK_MS = 5 * 60_000;

export type ConnectionState = "ONLINE" | "OFFLINE" | "SYNCING" | "SYNC_ERROR";

/** The connection as shown to staff. Undefined on a terminal that is not connected. */
export function useConnection() {
  const server = useSyncExternalStore(
    subscribeToServer,
    getServerState,
    () => "unknown" as const,
  );
  const sales = useSalesSync();
  if (!sales?.isConnected) return undefined;

  const lastResult = sales.history[0]?.result;
  const hasProblem =
    sales.failed.length > 0 ||
    sales.isRevoked ||
    (sales.waitingCount > 0 &&
      (lastResult === "error" || lastResult === "incomplete"));
  const state: ConnectionState =
    server === "unreachable"
      ? "OFFLINE"
      : sales.isSending || server === "unknown"
        ? "SYNCING"
        : hasProblem
          ? "SYNC_ERROR"
          : "ONLINE";
  return { state, sales };
}

/** True when the browser may soon be unable to save sales. */
export function useIsStorageLow(): boolean {
  const [isLow, setIsLow] = useState<boolean>(false);
  useEffect(() => {
    let isActive = true;
    const check = () =>
      checkStorage().then((result) => {
        if (isActive) setIsLow(result);
      });
    void check();
    const interval = setInterval(check, STORAGE_CHECK_MS);
    return () => {
      isActive = false;
      clearInterval(interval);
    };
  }, []);
  return isLow;
}
