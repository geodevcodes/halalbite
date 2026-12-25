"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, RotateCw } from "lucide-react";
import type { SalesSyncResult } from "@/lib/db/pos-db";
import { operationLabel } from "@/lib/orders/labels";
import { useSalesSync } from "@/lib/sync/hooks";
import { retrySales } from "@/lib/sync/run";

const MESSAGES: Record<SalesSyncResult, string> = {
  synced: "All sales are sent.",
  incomplete: "Some sales were not accepted. They are still on this terminal.",
  "not-registered": "This terminal is not connected yet.",
  revoked: "This terminal was disconnected. A manager needs to sign in again.",
  offline: "The server cannot be reached. Sales are sent when it is back.",
  error: "Sending did not work. The sales are still on this terminal.",
};

function OperationList({
  operations,
  reasonClass,
}: {
  operations: {
    operationId: string;
    orderNumber: string;
    type: string;
    error: string | null;
  }[];
  reasonClass: string;
}) {
  return (
    <ul className="space-y-2 max-h-48 overflow-y-auto text-xs">
      {operations.map((operation) => (
        <li key={operation.operationId} className="text-zinc-300">
          <span className="font-semibold">
            {operationLabel(operation.type, operation.orderNumber)}
          </span>
          <span className={`block ${reasonClass}`}>{operation.error}</span>
        </li>
      ))}
    </ul>
  );
}

/** Shows managers what was sent, what was not and why, with a retry button. */
export function SalesStatus() {
  const sales = useSalesSync();
  const [isRetrying, setIsRetrying] = useState<boolean>(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!sales) return null;

  const handleRetry = async () => {
    setIsRetrying(true);
    setMessage(MESSAGES[await retrySales()]);
    setIsRetrying(false);
  };

  const hasFailed = sales.failed.length > 0;
  const isWaiting = sales.waitingCount > 0;
  const rows = [
    ["Waiting to be sent", String(sales.waitingCount)],
    ["Refused by the server", String(sales.failed.length)],
    ["Accepted, needs a manager's check", String(sales.reviewCount)],
    [
      "Last sent",
      sales.lastSentAt ? new Date(sales.lastSentAt).toLocaleString() : "Never",
    ],
  ];

  return (
    <section
      aria-label="Sales sync"
      className="rounded-lg bg-raised border border-line-strong p-5 space-y-4"
    >
      <div
        className={`flex items-center gap-2 text-sm font-bold ${
          hasFailed
            ? "text-red-400"
            : isWaiting
              ? "text-amber-300"
              : "text-emerald-400"
        }`}
      >
        {hasFailed ? (
          <AlertCircle size={16} />
        ) : isWaiting ? (
          <Clock size={16} />
        ) : (
          <CheckCircle2 size={16} />
        )}
        {hasFailed
          ? "Some sales could not be sent"
          : isWaiting
            ? "Sales waiting to be sent"
            : "No sales waiting"}
      </div>
      <dl className="space-y-2 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-zinc-400">{label}</dt>
            <dd className="text-ink font-medium text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {isWaiting && sales.history[0]?.message && (
        <p className="text-[11px] text-amber-300">{sales.history[0].message}</p>
      )}
      {hasFailed && (
        <OperationList operations={sales.failed} reasonClass="text-red-400" />
      )}
      {sales.review.length > 0 && (
        <>
          <OperationList operations={sales.review} reasonClass="text-amber-300" />
          <Link
            href="/manager"
            className="block text-xs font-semibold text-orange-400 hover:text-orange-300"
          >
            Check these as a manager
          </Link>
        </>
      )}
      {(isWaiting || hasFailed) && (
        <p className="text-[11px] text-zinc-400">
          These sales are only on this terminal. Do not clear this
          browser&apos;s data.
        </p>
      )}
      {sales.history.length > 0 && (
        <details className="text-xs text-zinc-400">
          <summary className="cursor-pointer hover:text-ink">History</summary>
          <ul className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
            {sales.history.map((entry) => (
              <li key={entry.id}>
                <span className="text-zinc-300">
                  {new Date(entry.at).toLocaleString()}
                </span>
                : {entry.sentCount} sent
                {entry.failedCount > 0 && `, ${entry.failedCount} refused`}
                {entry.message && `. ${entry.message}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      <button
        type="button"
        onClick={handleRetry}
        disabled={isRetrying}
        className="w-full py-2.5 rounded-[3px] bg-control hover:bg-control-strong text-ink font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
      >
        <RotateCw size={14} className={isRetrying ? "animate-spin" : ""} />
        {isRetrying ? "Sending..." : "Send sales now"}
      </button>
      {message && (
        <p role="status" className="text-xs text-zinc-300 text-center">
          {message}
        </p>
      )}
    </section>
  );
}
