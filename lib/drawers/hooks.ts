"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/pos-db";
import type { CurrentDay, ManagerApi } from "@/lib/manager/api";
import { readCashier } from "@/lib/session/session";
import { findOpenDrawer } from "./current";
import { readDrawerReport } from "./report";

const REFRESH_MS = 60_000;

/** The signed-in cashier's open drawer. Undefined while loading. */
export function useOwnDrawer() {
  return useLiveQuery(async () => {
    const cashier = await readCashier(db);
    if (!cashier) return null;
    return { cashier, drawer: (await findOpenDrawer(db, cashier.id)) ?? null };
  });
}

/** What the signed-in cashier may see of this terminal's drawers. */
export function useTerminalDrawers() {
  return useLiveQuery(async () => {
    const cashier = await readCashier(db);
    const terminal = await db.terminal.get("current");
    if (!cashier || !terminal) return null;
    const own = (await findOpenDrawer(db, cashier.id)) ?? null;
    const others =
      cashier.role === "MANAGER"
        ? await db.drawers
            .where("status")
            .equals("OPEN")
            .filter((drawer) => drawer.cashierId !== cashier.id)
            .toArray()
        : [];
    const counted = (
      await db.drawers
        .where("status")
        .equals("CLOSED")
        .filter(
          ({ cashierId }) =>
            cashierId === cashier.id || cashier.role === "MANAGER",
        )
        .toArray()
    )
      .sort((a, b) => (b.closed?.at ?? 0) - (a.closed?.at ?? 0))
      .slice(0, 10);
    const report = (drawer: (typeof counted)[number]) =>
      readDrawerReport(db, [drawer]);
    return {
      cashier,
      terminal,
      currency: (await db.settings.get("current"))?.currency ?? "NGN",
      own: own && { drawer: own, report: await report(own) },
      others,
      counted: await Promise.all(
        counted.map(async (drawer) => ({
          drawer,
          report: await report(drawer),
        })),
      ),
    };
  });
}

/** The whole restaurant's day from the server, once a minute, for a manager. */
export function useCurrentDay(
  api: ManagerApi | null,
  onError: (error: unknown) => void,
) {
  const [result, setResult] = useState<{
    api: ManagerApi;
    day: CurrentDay;
    loadedAt: number;
  } | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    try {
      const day = await api.currentDay();
      setResult({ api, day, loadedAt: Date.now() });
    } catch (error) {
      onError(error);
    }
  }, [api, onError]);

  useEffect(() => {
    // Not directly, so that nothing is set while the effect runs.
    const first = setTimeout(() => void load(), 0);
    const interval = setInterval(() => void load(), REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [load]);

  return { result: result?.api === api ? result : null, reload: load };
}
