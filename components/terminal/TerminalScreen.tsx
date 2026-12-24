"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, RotateCw } from "lucide-react";
import { ApiError } from "@/lib/catalog/api";
import { useTerminal } from "@/lib/catalog/hooks";
import { UnsentOrdersError } from "@/lib/catalog/store";
import {
  addStaffMember,
  registerTerminal,
  syncCatalog,
  WrongRestaurantError,
  type CatalogSyncResult,
} from "@/lib/catalog/sync";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { SalesStatus } from "@/components/sync/SalesStatus";
import type { LocalStaffMember, LocalTerminal } from "@/lib/db/pos-db";
import { ThemeToggle } from "@/components/ThemeToggle";

const SYNC_MESSAGES: Record<CatalogSyncResult, string> = {
  synced: "The menu is up to date.",
  offline: "The server cannot be reached. The stored menu still works.",
  revoked: "This terminal was disconnected. A manager needs to sign in again.",
  "not-registered": "This terminal is not connected yet.",
  error: "The menu could not be updated. Please try again.",
};

export function TerminalScreen() {
  const terminal = useTerminal();
  const [message, setMessage] = useState<string | null>(null);

  const registration = terminal?.registration;
  const needsSignIn = terminal && (!registration || registration.isRevoked);

  return (
    <div className="min-h-screen w-full bg-page text-ink flex flex-col select-none">
      <header className="h-14 bg-panel border-b border-line px-4 flex items-center gap-3 shrink-0">
        <Link
          href="/"
          className="w-8 h-8 rounded-md bg-control hover:bg-control-strong text-zinc-300 hover:text-ink flex items-center justify-center transition-colors"
          title="Return to Dashboard Hub"
        >
          <ArrowLeft size={16} />
        </Link>
        <h1 className="text-sm font-bold">Terminal</h1>
        <div className="ml-auto flex items-center gap-2">
          <ConnectionIndicator align="right" />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 bg-well p-6">
        <div className="max-w-md mx-auto space-y-4">
          {registration && (
            <TerminalStatus
              registration={registration}
              productCount={terminal.productCount}
              tableCount={terminal.tableCount}
              onSynced={(result) => setMessage(SYNC_MESSAGES[result])}
            />
          )}
          {registration && <SalesStatus />}
          {registration && !registration.isRevoked && (
            <CashierList
              staff={terminal.staff}
              onAdded={(result) =>
                setMessage(
                  result === "synced"
                    ? "The cashier can sign in now."
                    : "The cashier was added and will appear after the next update."
                )
              }
            />
          )}
          {needsSignIn && (
            <RegistrationForm
              isReconnecting={!!registration}
              onRegistered={(result) => setMessage(SYNC_MESSAGES[result])}
            />
          )}
          {message && (
            <p role="status" className="text-xs text-zinc-300 text-center">
              {message}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

function TerminalStatus({
  registration,
  productCount,
  tableCount,
  onSynced,
}: {
  registration: LocalTerminal;
  productCount: number;
  tableCount: number;
  onSynced: (result: CatalogSyncResult) => void;
}) {
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isPersistent, setIsPersistent] = useState<boolean | null>(null);
  const isReady = registration.hasFullCatalog && productCount > 0;

  useEffect(() => {
    navigator.storage?.persisted?.().then(setIsPersistent, () => {});
  }, []);

  const handleSync = async () => {
    setIsSyncing(true);
    onSynced(await syncCatalog());
    setIsSyncing(false);
  };

  const rows = [
    ["Restaurant", registration.restaurantName],
    ["Terminal", registration.deviceName],
    ["Stored menu items", String(productCount)],
    ["Stored tables", String(tableCount)],
    [
      "Last menu update",
      registration.lastSyncedAt
        ? new Date(registration.lastSyncedAt).toLocaleString()
        : "Never",
    ],
  ];

  return (
    <section className="rounded-lg bg-raised border border-line-strong p-5 space-y-4">
      <div
        className={`flex items-center gap-2 text-sm font-bold ${
          isReady ? "text-emerald-400" : "text-amber-300"
        }`}
      >
        {isReady ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
        {isReady ? "Menu stored on this terminal" : "Menu not stored yet"}
      </div>
      <dl className="space-y-2 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-zinc-400">{label}</dt>
            <dd className="text-ink font-medium text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {isPersistent === false && (
        <p className="text-[11px] text-amber-300">
          The browser may clear this data when the disk is full. Install the app
          to protect it.
        </p>
      )}
      <button
        type="button"
        onClick={handleSync}
        disabled={isSyncing}
        className="w-full py-2.5 rounded-[3px] bg-control hover:bg-control-strong text-ink font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
      >
        <RotateCw size={14} className={isSyncing ? "animate-spin" : ""} />
        {isSyncing ? "Updating..." : "Update menu now"}
      </button>
    </section>
  );
}

const fieldClass =
  "w-full h-10 px-3 rounded-lg border border-zinc-700 bg-panel text-sm text-ink placeholder-zinc-500 focus:outline-none focus:border-orange-500 select-text";

function CashierList({
  staff,
  onAdded,
}: {
  staff: LocalStaffMember[];
  onAdded: (result: CatalogSyncResult) => void;
}) {
  const [isAdding, setIsAdding] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await addStaffMember({
        name: String(values.get("name")).trim(),
        pin: String(values.get("pin")),
        email: String(values.get("email")),
        password: String(values.get("password")),
      });
      setIsAdding(false);
      onAdded(result);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      form.reset();
      setIsSubmitting(false);
    }
  };

  return (
    <section className="rounded-lg bg-raised border border-line-strong p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold">Cashiers</h2>
        {!isAdding && (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="text-xs font-semibold text-orange-400 hover:text-orange-300 cursor-pointer"
          >
            Add cashier
          </button>
        )}
      </div>
      {staff.length === 0 ? (
        <p className="text-xs text-amber-300">
          Add a cashier before taking orders on this terminal.
        </p>
      ) : (
        <ul className="space-y-1 text-xs text-zinc-300">
          {staff.map((person) => (
            <li key={person.id}>{person.name}</li>
          ))}
        </ul>
      )}
      {isAdding && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-[11px] text-zinc-400">
            <span>Cashier name</span>
            <input name="name" required maxLength={60} className={fieldClass} />
          </label>
          <label className="block space-y-1 text-[11px] text-zinc-400">
            <span>New PIN (4 to 8 digits)</span>
            <input
              name="pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,8}"
              required
              autoComplete="off"
              className={fieldClass}
            />
          </label>
          <label className="block space-y-1 text-[11px] text-zinc-400">
            <span>Manager email</span>
            <input
              name="email"
              type="email"
              required
              autoComplete="off"
              className={fieldClass}
            />
          </label>
          <label className="block space-y-1 text-[11px] text-zinc-400">
            <span>Manager password</span>
            <input
              name="password"
              type="password"
              required
              autoComplete="off"
              className={fieldClass}
            />
          </label>
          {error && (
            <p role="alert" className="text-xs text-red-400">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-[3px] bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? "Adding..." : "Save cashier"}
          </button>
        </form>
      )}
    </section>
  );
}

function RegistrationForm({
  isReconnecting,
  onRegistered,
}: {
  isReconnecting: boolean;
  onRegistered: (result: CatalogSyncResult) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await registerTerminal({
        email: String(values.get("email")),
        password: String(values.get("password")),
        deviceName: String(values.get("deviceName")),
      });
      // Asks the browser not to clear this terminal's data when space is low.
      await navigator.storage?.persist?.().catch(() => false);
      onRegistered(result);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      form.reset();
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg bg-raised border border-line-strong p-5 space-y-4"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-bold">
          {isReconnecting ? "Reconnect this terminal" : "Connect this terminal"}
        </h2>
        <p className="text-xs text-zinc-400">
          A manager signs in once to download the restaurant&apos;s menu and
          tables. The password is not stored.
        </p>
      </div>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Terminal name</span>
        <input
          name="deviceName"
          required
          maxLength={60}
          placeholder="e.g. Front counter"
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Manager email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="off"
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Password</span>
        <input
          name="password"
          type="password"
          required
          autoComplete="off"
          className={fieldClass}
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full py-2.5 rounded-[3px] bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
      >
        {isSubmitting ? "Connecting..." : "Connect"}
      </button>
    </form>
  );
}

function describeError(error: unknown): string {
  if (error instanceof UnsentOrdersError) {
    return "This terminal still holds sales of another restaurant that were not sent. They must be sent first.";
  }
  if (error instanceof WrongRestaurantError) {
    return "This manager belongs to another restaurant.";
  }
  if (!(error instanceof ApiError) || error.status >= 500) {
    return "The server cannot be reached. Check the connection and try again.";
  }
  if (error.status === 401) return "Incorrect email or password.";
  if (error.status === 403) return "Only a manager can do this.";
  if (error.status === 409) return "Choose a different PIN.";
  if (error.status === 429) return "Too many attempts. Wait a minute.";
  return "That did not work. Please try again.";
}
