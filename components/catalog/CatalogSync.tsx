"use client";

import { useEffect } from "react";
import { syncCatalog } from "@/lib/catalog/sync";
import { onReconnected } from "@/lib/connection/status";

// Often, because this also brings the other terminals' tables and sales.
const SYNC_INTERVAL_MS = 30_000;

/** Keeps the stored menu up to date while the POS is open. Shows nothing. */
export function CatalogSync() {
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible") void syncCatalog();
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

  return null;
}
