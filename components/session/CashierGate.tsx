"use client";

import React, { Activity, useEffect, useState } from "react";
import { PosLoginScreen } from "@/components/PosLoginScreen";
import { db } from "@/lib/db/pos-db";
import { useCashier } from "@/lib/session/hooks";
import { keepSessionActive } from "@/lib/session/session";

const ACTIVITY_INTERVAL_MS = 60 * 1000;

/**
 * Asks for a cashier PIN before showing a screen. A device that is not connected
 * to a restaurant is asked to connect first.
 */
export function CashierGate({ children }: { children: React.ReactNode }) {
  const cashier = useCashier();
  const isOpen = cashier.status === "signed-in";
  const [wasOpened, setWasOpened] = useState<boolean>(false);
  if (isOpen && !wasOpened) setWasOpened(true);

  useEffect(() => {
    if (cashier.status !== "signed-in") return;
    let lastSaved = 0;
    const onActivity = () => {
      if (Date.now() - lastSaved < ACTIVITY_INTERVAL_MS) return;
      lastSaved = Date.now();
      keepSessionActive(db).catch((error) =>
        console.error("Activity could not be saved:", error),
      );
    };
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    return () => {
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [cashier.status]);

  return (
    <>
      {cashier.status === "loading" && !wasOpened && (
        <div className="h-dvh w-full bg-page" />
      )}
      {(cashier.status === "signed-out" ||
        cashier.status === "not-connected") && <PosLoginScreen />}
      {/* Hidden, not removed, so that locking does not lose an open ticket. */}
      {wasOpened && (
        <Activity mode={isOpen || cashier.status === "loading" ? "visible" : "hidden"}>
          {children}
        </Activity>
      )}
    </>
  );
}
