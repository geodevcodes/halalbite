"use client";

import { useEffect } from "react";
import { liveQuery } from "dexie";
import { onReconnected } from "@/lib/connection/status";
import { db } from "@/lib/db/pos-db";
import { backoff } from "@/lib/sync/engine";
import { syncSales } from "@/lib/sync/run";

const CHECK_INTERVAL_MS = 30_000;

/** Sends sales to the server while the POS is open. Shows nothing. */
export function SalesSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let isStopped = false;

    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        void sync();
      }, delay);
    };
    const sync = async () => {
      const result = await syncSales();
      if (isStopped) return;
      if (result === "synced" || result === "not-registered") {
        failures = 0;
        schedule(CHECK_INTERVAL_MS);
      } else if (timer === undefined || failures === 0) {
        // While a retry is already planned, a sale made offline does not push
        // it further away.
        failures++;
        schedule(backoff(failures));
      }
    };
    const syncAfresh = () => {
      failures = 0;
      clearTimeout(timer);
      timer = undefined;
      void sync();
    };
    const syncWhenVisible = () => {
      if (document.visibilityState === "visible") syncAfresh();
    };

    // Emits at once, then after every saved sale, in whichever window, and when
    // the terminal is reconnected. No sale ever waits for this.
    let lastSeen: string | undefined;
    const newSales = liveQuery(async () => {
      const lastSequence = await db.syncQueue.orderBy("sequence").lastKey();
      const terminal = await db.terminal.get("current");
      return `${lastSequence} ${terminal?.deviceId} ${terminal?.isRevoked}`;
    }).subscribe({
      next: (state) => {
        // Sending updates the queue too, which must not start it again.
        if (state === lastSeen) return;
        lastSeen = state;
        void sync();
      },
      error: (error) => console.error("The sales queue is not readable:", error),
    });
    const stopListening = onReconnected(syncAfresh);
    window.addEventListener("online", syncAfresh);
    document.addEventListener("visibilitychange", syncWhenVisible);
    return () => {
      isStopped = true;
      clearTimeout(timer);
      newSales.unsubscribe();
      stopListening();
      window.removeEventListener("online", syncAfresh);
      document.removeEventListener("visibilitychange", syncWhenVisible);
    };
  }, []);

  return null;
}
