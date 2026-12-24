"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/pos-db";
import type { ManagerApi } from "@/lib/manager/api";
import { readLocalReport, rangeOfDays } from "./local";
import type { SalesReport } from "./sales-report";

const REFRESH_MS = 60_000;

/**
 * This terminal's sales, updated with every sale and once a minute. Undefined
 * while loading, null when the terminal is not connected.
 */
export function useLocalReport(days: number) {
  const [tick, setTick] = useState<number>(0);
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), REFRESH_MS);
    return () => clearInterval(interval);
  }, []);
  const result = useLiveQuery(
    async () => ({
      days,
      report: await readLocalReport(db, rangeOfDays(days)),
      currency: (await db.settings.get("current"))?.currency ?? "NGN",
    }),
    [days, tick],
  );
  // Right after a change, the hook still returns the previous range.
  return result?.days === days ? result : undefined;
}

/** All terminals' sales from the server, once a minute, for a manager. */
export function useRestaurantReport(
  api: ManagerApi | null,
  days: number,
  onError: (error: unknown) => void,
) {
  const [result, setResult] = useState<{
    api: ManagerApi;
    days: number;
    report: SalesReport;
    loadedAt: number;
  } | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    try {
      const report = await api.salesReport(rangeOfDays(days));
      setResult({ api, days, report, loadedAt: Date.now() });
    } catch (error) {
      onError(error);
    }
  }, [api, days, onError]);

  useEffect(() => {
    // Not directly, so that nothing is set while the effect runs.
    const first = setTimeout(() => void load(), 0);
    const interval = setInterval(() => void load(), REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [load]);

  const isCurrent = result?.api === api && result?.days === days;
  return { result: isCurrent ? result : null, reload: load };
}
