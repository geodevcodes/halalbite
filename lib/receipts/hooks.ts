"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/pos-db";
import { readReceipt, readUnprinted } from "./store";

/** A stored order's receipt. Undefined while loading and in the demo. */
export const useReceipt = (orderId: string | null) =>
  useLiveQuery(
    () => (orderId ? readReceipt(db, orderId, "RECEIPT") : null),
    [orderId],
  );

export const useUnprinted = () => useLiveQuery(() => readUnprinted(db));
