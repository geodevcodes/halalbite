"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/pos-db";
import type { ManagerApi } from "@/lib/manager/api";
import { rangeOf, type Period } from "@/lib/reports/period";
import {
  readLocalTransactions,
  type Transaction,
  type TransactionFilter,
  type TransactionTotals,
} from "./transactions";

const PAGE_SIZE = 50;
const TYPING_PAUSE_MS = 300;

/**
 * This terminal's payments, updated with every sale. Undefined while loading,
 * null when the terminal is not connected.
 */
export function useLocalTransactions(
  period: Period,
  { method, outcome, search }: TransactionFilter,
) {
  const key = JSON.stringify([period, method, outcome, search]);
  const [more, setMore] = useState({ key, pages: 1 });
  const pages = more.key === key ? more.pages : 1;
  const result = useLiveQuery(async () => {
    const list = await readLocalTransactions(
      db,
      // To the end of time, so that a sale made while this is open appears.
      { ...rangeOf(period), ...(isOpenEnded(period) && { to: Infinity }) },
      { method, outcome, search },
      pages * PAGE_SIZE,
    );
    return { key, list };
  }, [key, pages]);
  return {
    // Right after a change, the hook still returns the previous list.
    list: result?.key === key ? result.list : undefined,
    showMore: () => setMore({ key, pages: pages + 1 }),
  };
}

const isOpenEnded = (period: Period) =>
  typeof period === "number" || period === "month";

/** All terminals' payments from the server, a page at a time, for a manager. */
export function useRestaurantTransactions(
  api: ManagerApi | null,
  period: Period,
  { method, outcome, search }: TransactionFilter,
  onError: (error: unknown) => void,
) {
  const key = JSON.stringify([period, method, outcome, search]);
  const [result, setResult] = useState<{
    api: ManagerApi;
    key: string;
    range: { from: number; to: number };
    payments: Transaction[];
    totals: TransactionTotals | null;
    nextCursor: string | null;
    loadedAt: number;
  } | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  // Answers can arrive in another order than the questions were asked.
  const latest = useRef<object | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    const attempt = {};
    latest.current = attempt;
    const { from, to } = rangeOf(period);
    try {
      const page = await api.transactions({ from, to }, { method, outcome, search });
      if (latest.current !== attempt) return;
      setResult({ api, key, range: { from, to }, ...page, loadedAt: Date.now() });
    } catch (error) {
      if (latest.current === attempt) onError(error);
    }
  }, [api, key, period, method, outcome, search, onError]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      latest.current = null;
    };
  }, [load]);

  const current = result?.api === api && result?.key === key ? result : null;

  const showMore = async () => {
    if (!api || !current?.nextCursor || isLoadingMore) return;
    const attempt = latest.current;
    setIsLoadingMore(true);
    try {
      const page = await api.transactions(
        current.range,
        { method, outcome, search },
        current.nextCursor,
      );
      if (latest.current !== attempt) return;
      setResult({
        ...current,
        payments: [...current.payments, ...page.payments],
        nextCursor: page.nextCursor,
      });
    } catch (error) {
      if (latest.current === attempt) onError(error);
    } finally {
      setIsLoadingMore(false);
    }
  };

  return { result: current, reload: load, showMore, isLoadingMore };
}
