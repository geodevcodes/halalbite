"use client";

import React, { Activity, useEffect, useState } from "react";
import { PosLoginScreen } from "@/components/PosLoginScreen";
import { db } from "@/lib/db/pos-db";
import { useCashier } from "@/lib/session/hooks";
import { keepSessionActive } from "@/lib/session/session";

const ACTIVITY_INTERVAL_MS = 60 * 1000;

/**
 * Asks for a cashier PIN before showing a screen on a connected terminal. The
 * demo is open, as it always was.
 */
export function CashierGate({ children }: { children: React.ReactNode }) {
  const cashier = useCashier();
  const isOpen = cashier.status === "demo" || cashier.status === "signed-in";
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
        <div className="h-screen w-screen bg-[#121212]" />
      )}
      {cashier.status === "signed-out" && <PosLoginScreen />}
      {/* Hidden, not removed, so that locking does not lose an open ticket. */}
      {wasOpened && (
        <Activity mode={cashier.status === "signed-out" ? "hidden" : "visible"}>
          {children}
        </Activity>
      )}
    </>
  );
}
