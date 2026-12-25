"use client";

import { useCallback, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, RefreshCw } from "lucide-react";
import {
  ManagerSignInForm,
  useManagerSession,
} from "@/components/manager/ManagerSignIn";
import { describeError } from "@/components/manager/shared";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ApiError } from "@/lib/catalog/api";
import type { Period } from "@/lib/reports/period";
import { PeriodPicker, Pills } from "./PeriodPicker";

type Scope = "terminal" | "restaurant";

/** This terminal's own records, or everyone's with a manager's sign-in. */
export function useReportScope(initial: Scope = "terminal") {
  const [scope, setScope] = useState<Scope>(initial);
  const [error, setError] = useState<string | null>(null);
  const { api, message, signIn, signOut, expire } = useManagerSession();

  const handleError = useCallback(
    (cause: unknown) => {
      if (cause instanceof ApiError && cause.status === 401) expire();
      else setError(describeError(cause));
    },
    [expire],
  );
  const clearError = useCallback(() => setError(null), []);

  return {
    scope,
    setScope: (next: Scope) => {
      setError(null);
      setScope(next);
    },
    /** Set while a manager looks at all terminals. */
    api: scope === "restaurant" ? api : null,
    message,
    signIn,
    signOut,
    error,
    handleError,
    clearError,
  };
}

const iconButton =
  "h-8 min-w-8 rounded-[4px] bg-control hover:bg-control-strong text-zinc-300 hover:text-ink flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default";

const TEXTS = {
  terminal: "This terminal",
  restaurant: "All terminals",
  terminalHint: "Made on this terminal, sent or not.",
  restaurantHint: "What the server has received from every terminal",
};

/** The frame that Transactions and the reports share. */
export function ReportPage({
  title,
  purpose,
  period,
  onPeriodChange,
  scope,
  isConnected,
  loadedAt,
  onRefresh,
  onPrint,
  texts = TEXTS,
  children,
}: {
  title: string;
  /** Finishes "Connect this terminal to your restaurant to see its ...". */
  purpose: string;
  /** Left out by reports that cover the time since the last one. */
  period?: Period;
  onPeriodChange?: (period: Period) => void;
  scope: ReturnType<typeof useReportScope>;
  isConnected: boolean;
  /** When the server answered. */
  loadedAt: number | undefined;
  onRefresh: () => Promise<void>;
  /** Left out where there is nothing to print. */
  onPrint?: { label: string; action: (() => void) | null };
  /** Leave out `terminal` when there is nothing to choose. */
  texts?: Omit<typeof TEXTS, "terminal"> & { terminal?: string };
  children: ReactNode;
}) {
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const isRestaurant = scope.scope === "restaurant";

  const handleRefresh = async () => {
    scope.clearError();
    setIsRefreshing(true);
    await onRefresh();
    setIsRefreshing(false);
  };

  let content = children;
  if (!isConnected) {
    content = (
      <div className="py-24 flex flex-col items-center gap-3 text-center text-zinc-400 text-xs">
        <p>Connect this terminal to your restaurant to see its {purpose}.</p>
        <Link href="/terminal" className="text-orange-400 font-semibold">
          Connect terminal
        </Link>
      </div>
    );
  } else if (isRestaurant && !scope.api) {
    content = (
      <ManagerSignInForm message={scope.message} onSignedIn={scope.signIn} />
    );
  }

  return (
    <div className="min-h-screen w-full bg-page text-ink flex flex-col select-none overflow-x-hidden">
      <header className="fixed top-0 left-0 right-0 h-14 bg-panel border-b border-line px-3 sm:px-5 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="w-8 h-8 rounded-md bg-control hover:bg-control-strong text-zinc-300 hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
            title="Return to Dashboard Hub"
          >
            <ArrowLeft size={16} />
          </Link>
          <h1 className="text-base sm:text-lg font-bold tracking-tight">
            {title}
          </h1>
          <ConnectionIndicator />
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle className="rounded-[4px]!" />
          {isRestaurant && scope.api && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className={iconButton}
              title="Refresh"
            >
              <RefreshCw
                size={14}
                className={isRefreshing ? "animate-spin text-orange-400" : ""}
              />
            </button>
          )}
          {isConnected && onPrint && (
            <button
              type="button"
              onClick={() => onPrint.action?.()}
              disabled={!onPrint.action}
              className={`${iconButton} px-3 text-xs font-medium`}
            >
              <Printer size={13} />
              <span>{onPrint.label}</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 pt-[72px] pb-12 px-3 sm:px-5 max-w-7xl w-full mx-auto space-y-4">
        {isConnected && (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              {texts.terminal && (
                <Pills
                  label="Terminals"
                  value={scope.scope}
                  options={[
                    ["terminal", texts.terminal],
                    ["restaurant", texts.restaurant],
                  ]}
                  onChange={scope.setScope}
                />
              )}
              {period !== undefined && onPeriodChange && (
                <PeriodPicker
                  value={period}
                  onChange={(next) => {
                    scope.clearError();
                    onPeriodChange(next);
                  }}
                />
              )}
            </div>
            <p className="text-xs text-zinc-400">
              {!isRestaurant
                ? texts.terminalHint
                : loadedAt
                  ? `${texts.restaurantHint}, at ${new Date(loadedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
                  : `${texts.restaurantHint}.`}
              {isRestaurant && scope.api && (
                <button
                  type="button"
                  onClick={scope.signOut}
                  className="ml-3 font-semibold text-zinc-300 hover:text-ink cursor-pointer"
                >
                  Sign out
                </button>
              )}
            </p>
          </>
        )}
        {scope.error && scope.api && (
          <p role="alert" className="text-xs text-amber-300">
            {scope.error}
          </p>
        )}
        {content}
      </main>
    </div>
  );
}
