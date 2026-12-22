"use client";

import React, { useState } from "react";
import { AlertTriangle, ArrowRightLeft } from "lucide-react";
import { describeSaveError } from "@/components/quick-sales/saveError";
import { db, type LocalOpenTable } from "@/lib/db/pos-db";
import { moveOrder } from "@/lib/orders/store";

/** Explains that other terminals also have an order on this table. */
export function OtherOrdersNotice({
  others,
  isShared,
}: {
  others: LocalOpenTable[];
  /** This terminal has an order on the table as well. */
  isShared: boolean;
}) {
  return (
    <div
      role="status"
      className="flex gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 p-2.5 text-[11px] text-amber-200"
    >
      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
      <div className="space-y-1">
        {others.map((other) => (
          <p key={other.orderId}>
            Order #{other.orderNumber} on terminal {other.deviceName} is
            {isShared ? " also" : ""} at this table.
          </p>
        ))}
        <p>
          {isShared
            ? "Move one of the orders, or carry on if the guests share the table."
            : "It can only be opened on that terminal."}
        </p>
      </div>
    </div>
  );
}

/** Moves an order that is stored on this terminal to a free table. */
export function MoveOrder({
  orderId,
  freeTables,
  onMoved,
}: {
  orderId: string;
  freeTables: { id: string; name: string }[];
  onMoved: () => void;
}) {
  const [isChoosing, setIsChoosing] = useState<boolean>(false);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleMove = async (table: { id: string; name: string }) => {
    setIsMoving(true);
    setError(null);
    try {
      await moveOrder(db, orderId, table);
      onMoved();
    } catch (cause) {
      setError(describeSaveError(cause));
      setIsMoving(false);
    }
  };

  if (!isChoosing) {
    return (
      <button
        type="button"
        onClick={() => setIsChoosing(true)}
        className="w-full py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
      >
        <ArrowRightLeft size={14} /> Move to another table
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-400">
        {freeTables.length > 0 ? "Move to:" : "No other table is free."}
      </p>
      <div className="flex flex-wrap gap-2">
        {freeTables.map((table) => (
          <button
            key={table.id}
            type="button"
            disabled={isMoving}
            onClick={() => handleMove(table)}
            aria-label={`Move to ${table.name}`}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {table.name}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
