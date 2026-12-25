"use client";

import { useEffect } from "react";
import { checkServer } from "@/lib/connection/status";
import { db } from "@/lib/db/pos-db";

const CHECK_INTERVAL_MS = 15_000;

/** Keeps checking that the server can be reached. Shows nothing. */
export function ConnectionMonitor() {
  useEffect(() => {
    const check = async () => {
      // Before it is connected, a terminal needs no server.
      if (await db.terminal.get("current")) await checkServer();
    };
    const checkNow = () => {
      check().catch((error) =>
        console.error("The connection could not be checked:", error),
      );
    };
    checkNow();
    // An installed app is allowed to keep its data when the disk is full.
    if (window.matchMedia("(display-mode: standalone)").matches) {
      navigator.storage?.persist?.().catch(() => false);
    }
    const interval = setInterval(checkNow, CHECK_INTERVAL_MS);
    window.addEventListener("online", checkNow);
    window.addEventListener("offline", checkNow);
    document.addEventListener("visibilitychange", checkNow);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", checkNow);
      window.removeEventListener("offline", checkNow);
      document.removeEventListener("visibilitychange", checkNow);
    };
  }, []);

  return null;
}
