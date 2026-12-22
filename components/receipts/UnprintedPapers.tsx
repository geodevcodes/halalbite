"use client";

import React from "react";
import { Printer } from "lucide-react";
import { useUnprinted } from "@/lib/receipts/hooks";
import { printOrder } from "@/lib/receipts/print";

/** Receipts and kitchen orders that still have to be printed. */
export function UnprintedPapers() {
  const unprinted = useUnprinted();
  if (!unprinted?.length) return null;
  return (
    <section
      aria-label="Not printed"
      className="mx-4 mt-3 rounded-md bg-amber-500/10 border border-amber-500/30 p-2.5 flex flex-wrap items-center gap-2 text-xs text-amber-200"
    >
      <Printer size={14} />
      <span className="font-semibold">Not printed yet:</span>
      {unprinted.map((job) => (
        <button
          key={job.id}
          type="button"
          onClick={() => printOrder(job.orderId, job.kind)}
          className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 font-semibold cursor-pointer"
        >
          {job.kind === "KITCHEN" ? "Kitchen order" : "Receipt"} #
          {job.orderNumber}
        </button>
      ))}
    </section>
  );
}
