"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/pos-db";
import { readCashier } from "./session";

const EXPIRY_CHECK_MS = 30 * 1000;

export type CashierState =
  | { status: "loading" }
  /** Not a restaurant's terminal: the demo has no sign-in of its own. */
  | { status: "demo" }
  | {
      status: "signed-out";
      restaurantName: string;
      hasStaff: boolean;
      /** False until the first download, which brings the cashiers, is done. */
      isDownloaded: boolean;
    }
  | { status: "signed-in"; restaurantName: string; name: string };

/** Who is using this terminal, in every window at once. */
export function useCashier(): CashierState {
  // A session also ends by time alone, without any change to the database.
  const [tick, setTick] = useState<number>(0);
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), EXPIRY_CHECK_MS);
    return () => clearInterval(interval);
  }, []);

  return (
    useLiveQuery(async (): Promise<CashierState> => {
      const terminal = await db.terminal.get("current");
      if (!terminal) return { status: "demo" };
      const { restaurantName } = terminal;
      const cashier = await readCashier(db);
      if (cashier) {
        return { status: "signed-in", restaurantName, name: cashier.name };
      }
      const hasStaff = (await db.staff.count()) > 0;
      return {
        status: "signed-out",
        restaurantName,
        hasStaff,
        isDownloaded: terminal.hasFullCatalog,
      };
    }, [tick]) ?? { status: "loading" }
  );
}
