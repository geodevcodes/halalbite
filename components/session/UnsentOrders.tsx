"use client";

import Link from "next/link";
import { useSalesSync } from "@/lib/sync/hooks";

/** How much of this terminal's sales the server does not have yet. */
export function UnsentOrders() {
  const sales = useSalesSync();
  if (!sales?.isConnected) {
    return (
      <span className="text-emerald-500 font-bold" title="Offline Ready">
        ☁
      </span>
    );
  }
  if (sales.failed.length > 0) {
    return (
      <Link href="/terminal" className="text-red-400 font-semibold underline">
        {sales.failed.length} could not be sent
      </Link>
    );
  }
  if (sales.waitingCount === 0) {
    return <span>{sales.lastSentAt ? "All sales sent" : "Nothing to send"}</span>;
  }
  return (
    <span
      className="text-amber-300 font-semibold"
      title="Stored on this terminal only. Do not clear this browser's data."
    >
      {sales.waitingCount} not sent yet
    </span>
  );
}
