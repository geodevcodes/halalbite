"use client";

import { useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { onReconnected } from "@/lib/connection/status";
import { db } from "@/lib/db/pos-db";
import { syncKitchen } from "./run";
import { readKitchen } from "./store";

// Food should not wait for the next menu update.
const SYNC_INTERVAL_MS = 10_000;

/** The kitchen's tickets, live. Undefined while loading. */
export const useKitchen = () => useLiveQuery(() => readKitchen(db));

/** Exchanges tickets with the other terminals while a kitchen screen is open. */
export function useKitchenSync() {
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible") void syncKitchen();
    };
    sync();
    const interval = setInterval(sync, SYNC_INTERVAL_MS);
    const stopListening = onReconnected(sync);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(interval);
      stopListening();
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
}
