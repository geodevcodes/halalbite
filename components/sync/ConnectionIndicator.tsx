"use client";

import React, { useState } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import {
  useConnection,
  useIsStorageLow,
  type ConnectionState,
} from "@/lib/connection/hooks";
import { checkServer } from "@/lib/connection/status";
import { syncCatalog } from "@/lib/catalog/sync";
import { TerminalName } from "@/components/terminal/TerminalName";
import { retrySales } from "@/lib/sync/run";

const STATES: Record<
  ConnectionState,
  { label: string; text: string; dot: string; explanation: string }
> = {
  ONLINE: {
    label: "Online",
    text: "text-emerald-400",
    dot: "bg-emerald-400",
    explanation: "Sales are sent to the server as they are made.",
  },
  OFFLINE: {
    label: "Offline",
    text: "text-amber-300",
    dot: "bg-amber-400",
    explanation:
      "Keep selling. Sales are saved on this terminal and sent when the server is back.",
  },
  SYNCING: {
    label: "Syncing",
    text: "text-sky-300",
    dot: "bg-sky-400 animate-pulse",
    explanation: "Checking the connection and sending sales.",
  },
  SYNC_ERROR: {
    label: "Sync problem",
    text: "text-red-400",
    dot: "bg-red-400",
    explanation:
      "Some sales were not accepted. They are still saved on this terminal.",
  },
};

/** This terminal's name and connection, always visible; more about it after a click. */
export function ConnectionIndicator({
  align = "left",
}: {
  align?: "left" | "right";
}) {
  const connection = useConnection();
  const isStorageLow = useIsStorageLow();
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  if (!connection) return null;

  const { state, sales } = connection;
  const { label, text, dot, explanation } = STATES[state];
  const rows = [
    ["Orders to send", String(sales.waitingOrderCount)],
    ["Payments to send", String(sales.waitingPaymentCount)],
    ["Refused by the server", String(sales.failed.length)],
    [
      "Last sent",
      sales.lastSentAt ? new Date(sales.lastSentAt).toLocaleString() : "Never",
    ],
  ];

  const handleSync = async () => {
    setIsSyncing(true);
    await Promise.all([checkServer(), retrySales(), syncCatalog()]);
    setIsSyncing(false);
  };

  return (
    <div
      className={`relative flex flex-col gap-0.5 ${align === "right" ? "items-end" : "items-start"}`}
      onKeyDown={(event) => event.key === "Escape" && setIsOpen(false)}
    >
      <TerminalName className="max-w-20 lg:max-w-40 text-[11px] leading-tight font-bold text-ink" />
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-label={`Connection: ${label}`}
        className={`px-2 py-0.5 rounded border border-line-strong bg-subtle hover:bg-control text-[10px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${text}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
        {label}
        {sales.waitingCount > 0 && ` · ${sales.waitingCount}`}
        {isStorageLow && <span className="text-amber-300">· Storage low</span>}
      </button>
      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />
          <div
            role="dialog"
            aria-label="Connection details"
            className={`absolute top-full mt-2 z-50 w-72 rounded-lg bg-raised border border-line-strong p-4 space-y-3 shadow-2xl text-xs text-ink ${
              align === "right" ? "right-0" : "left-0"
            }`}
          >
            <p className="text-zinc-300">
              {sales.isRevoked
                ? "This terminal was disconnected. A manager has to reconnect it under Terminal."
                : explanation}
            </p>
            {isStorageLow && (
              <p className="text-amber-300">
                This computer is almost out of disk space. Free some, or new
                sales may not be saved.
              </p>
            )}
            <dl className="space-y-1.5">
              {rows.map(([name, value]) => (
                <div key={name} className="flex justify-between gap-4">
                  <dt className="text-zinc-400">{name}</dt>
                  <dd className="font-medium text-right">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSync}
                disabled={isSyncing}
                className="flex-1 py-2 rounded bg-control-strong hover:bg-control-active font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCw size={12} className={isSyncing ? "animate-spin" : ""} />
                Sync now
              </button>
              <Link
                href="/terminal"
                className="flex-1 py-2 rounded bg-control-strong hover:bg-control-active font-semibold text-center"
              >
                Details
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
