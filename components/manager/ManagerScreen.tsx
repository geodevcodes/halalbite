"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { useTerminal } from "@/lib/catalog/hooks";
import { db } from "@/lib/db/pos-db";
import { openManagerSession, type ManagerApi } from "@/lib/manager/api";
import { Categories } from "./Categories";
import { Devices } from "./Devices";
import { FlaggedSales } from "./FlaggedSales";
import { MenuItems } from "./MenuItems";
import { Settings } from "./Settings";
import {
  describeError,
  fieldClass,
  openManagerTab,
  primaryClass,
} from "./shared";
import { Stock } from "./Stock";
import { TableConflicts } from "./TableConflicts";
import { UncertainPayments } from "./UncertainPayments";
import { ThemeToggle } from "@/components/ThemeToggle";

const IDLE_LIMIT_MS = 10 * 60_000;

const TABS = [
  { id: "sales", name: "Flagged sales", Content: FlaggedSales },
  { id: "payments", name: "Payments", Content: UncertainPayments },
  { id: "tables", name: "Tables", Content: TableConflicts },
  { id: "menu-items", name: "Menu items", Content: MenuItems },
  { id: "categories", name: "Categories", Content: Categories },
  { id: "stock", name: "Stock", Content: Stock },
  { id: "terminals", name: "Terminals", Content: Devices },
  { id: "settings", name: "Settings", Content: Settings },
];

/**
 * Puts right what terminals cannot decide on their own. It works on the server,
 * so it needs a connection and a manager's password every time.
 */
export function ManagerScreen() {
  const terminal = useTerminal();
  // Only in memory. Leaving the page or doing nothing for a while ends it.
  const [api, setApi] = useState<ManagerApi | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const wantedTab = useSearchParams().get("tab");
  const { id: tab, Content } =
    TABS.find(({ id }) => id === wantedTab) ?? TABS[0];

  const handleExpired = useCallback(() => {
    setApi(null);
    setMessage("Please sign in again.");
  }, []);

  useEffect(() => () => setApi(null), []);

  useEffect(() => {
    if (!api) return;
    let timer = setTimeout(handleExpired, IDLE_LIMIT_MS);
    const onActivity = () => {
      clearTimeout(timer);
      timer = setTimeout(handleExpired, IDLE_LIMIT_MS);
    };
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [api, handleExpired]);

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
        <h1 className="text-sm font-bold">Manager</h1>
        <div className="ml-auto flex items-center gap-3">
          <ConnectionIndicator align="right" />
          <ThemeToggle />
          {api && (
            <button
              type="button"
              onClick={() => {
                setApi(null);
                setMessage(null);
              }}
              className="text-xs font-semibold text-zinc-300 hover:text-ink cursor-pointer"
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 bg-well p-6">
        {terminal && !terminal.registration && (
          <p className="text-xs text-zinc-400 text-center">
            Connect this terminal to a restaurant first, under{" "}
            <Link href="/terminal" className="text-orange-400 font-semibold">
              Terminal
            </Link>
            .
          </p>
        )}
        {terminal?.registration && !api && (
          <SignInForm
            message={message}
            onSignedIn={(session) => {
              setMessage(null);
              setApi(session);
            }}
          />
        )}
        {api && (
          <div className="max-w-2xl mx-auto space-y-5">
            <nav className="flex flex-wrap gap-2" aria-label="Manager tools">
              {TABS.map(({ id, name }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => openManagerTab(id)}
                  className={`px-3.5 py-1.5 rounded-[4px] text-xs cursor-pointer ${
                    tab === id
                      ? "border border-brand-deep text-ink bg-subtle font-semibold"
                      : "border border-transparent text-zinc-400 hover:text-ink"
                  }`}
                >
                  {name}
                </button>
              ))}
            </nav>
            <Content key={tab} api={api} onExpired={handleExpired} />
          </div>
        )}
      </main>
    </div>
  );
}

function SignInForm({
  message,
  onSignedIn,
}: {
  message: string | null;
  onSignedIn: (api: ManagerApi) => void;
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
      onSignedIn(
        await openManagerSession(
          db,
          String(values.get("email")),
          String(values.get("password")),
        ),
      );
    } catch (cause) {
      setError(describeError(cause));
      form.reset();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-md mx-auto rounded-lg bg-raised border border-line-strong p-5 space-y-4"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-bold">Manager sign-in</h2>
        <p className="text-xs text-zinc-400">
          Needs a connection. You are signed out when you leave this page.
        </p>
      </div>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Manager email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="off"
          className={`${fieldClass} w-full`}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Password</span>
        <input
          name="password"
          type="password"
          required
          autoComplete="off"
          className={`${fieldClass} w-full`}
        />
      </label>
      {(error ?? message) && (
        <p role="alert" className="text-xs text-amber-300">
          {error ?? message}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className={`${primaryClass} w-full`}
      >
        {isSubmitting ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
