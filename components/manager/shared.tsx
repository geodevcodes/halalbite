"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/catalog/api";
import { syncCatalog, WrongRestaurantError } from "@/lib/catalog/sync";
import type { ManagerApi } from "@/lib/manager/api";

export interface SectionProps {
  api: ManagerApi;
  /** The server no longer accepts this sign-in. */
  onExpired: () => void;
}

export const fieldClass =
  "h-9 px-3 rounded-lg border border-zinc-700 bg-panel text-xs text-ink placeholder-zinc-500 focus:outline-none focus:border-orange-500 select-text";
export const buttonClass =
  "px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap";
export const primaryClass =
  "px-3 py-2 rounded-lg bg-[#0daa2b] hover:bg-[#0c9827] text-black text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap";

export function describeError(error: unknown): string {
  if (error instanceof WrongRestaurantError) {
    return "This manager belongs to another restaurant.";
  }
  if (!(error instanceof ApiError) || error.status >= 500) {
    return "The server cannot be reached. This page needs a connection.";
  }
  if (error.status === 401) return "Incorrect email or password.";
  if (error.status === 403) return "Only a manager can do this.";
  if (error.status === 404) return "Someone else already dealt with this.";
  if (error.status === 429) return "Too many attempts. Wait a minute.";
  return error.message || "That did not work. Please try again.";
}

/** Shows another part of the manager page, keeping the sign-in. */
export const openManagerTab = (tab: string) =>
  window.history.replaceState(null, "", `/manager?tab=${tab}`);

/** Loads a list from the server, and again after every change. */
export function useServerData<T>(
  load: () => Promise<T>,
  onExpired: () => void,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [attempt, setAttempt] = useState<number>(0);

  const handle = useCallback(
    (cause: unknown) => {
      if (cause instanceof ApiError && cause.status === 401) onExpired();
      else setError(describeError(cause));
    },
    [onExpired],
  );

  useEffect(() => {
    let isActive = true;
    load().then(
      (result) => isActive && setData(result),
      (cause) => isActive && handle(cause),
    );
    return () => {
      isActive = false;
    };
  }, [load, handle, attempt]);

  /** Returns whether it worked. */
  const change = async (work: () => Promise<unknown>): Promise<boolean> => {
    setIsBusy(true);
    setError(null);
    try {
      await work();
      // This terminal learns about it now instead of with the next check.
      void syncCatalog();
      setData(await load());
      return true;
    } catch (cause) {
      handle(cause);
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const clearError = () => setError(null);
  const reload = () => {
    clearError();
    setAttempt((count) => count + 1);
  };

  return { data, error, isBusy, change, clearError, reload };
}

export function Section({
  title,
  hint,
  error,
  isLoading,
  emptyText,
  onRetry,
  children,
}: {
  title: string;
  hint: string;
  error: string | null;
  isLoading: boolean;
  /** Set when there is nothing to show. */
  emptyText?: string | false;
  /** Offered next to the error. */
  onRetry?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-sm font-bold">{title}</h2>
        <p className="text-xs text-zinc-400">{hint}</p>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
      {error && onRetry && (
        <button type="button" onClick={onRetry} className={buttonClass}>
          Try again
        </button>
      )}
      {isLoading
        ? !error && <p className="text-xs text-zinc-500">Loading...</p>
        : emptyText && <p className="text-xs text-emerald-400">{emptyText}</p>}
      {children}
    </section>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  return (
    <li className="rounded-lg bg-raised border border-line-strong p-4 space-y-3 text-xs">
      {children}
    </li>
  );
}

/** Deletes after a second tap. */
export function ConfirmDelete({
  name,
  isBusy,
  blockedReason,
  onDelete,
}: {
  name: string;
  isBusy: boolean;
  /** Set when it cannot be deleted now. */
  blockedReason?: string;
  onDelete: () => Promise<boolean>;
}) {
  const [isAsking, setIsAsking] = useState<boolean>(false);
  if (!isAsking) {
    return (
      <button
        type="button"
        disabled={isBusy || blockedReason !== undefined}
        title={blockedReason}
        onClick={() => setIsAsking(true)}
        aria-label={`Delete ${name}`}
        className={buttonClass}
      >
        Delete
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={isBusy}
        onClick={async () => {
          if (!(await onDelete())) setIsAsking(false);
        }}
        className="px-3 py-2 rounded-lg bg-red-700 hover:bg-red-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
      >
        Yes, delete
      </button>
      <button
        type="button"
        disabled={isBusy}
        onClick={() => setIsAsking(false)}
        className={buttonClass}
      >
        Keep
      </button>
    </div>
  );
}
