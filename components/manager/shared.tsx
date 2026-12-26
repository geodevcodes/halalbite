"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, Share2 } from "lucide-react";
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
  const reload = useCallback(() => {
    setError(null);
    setAttempt((count) => count + 1);
  }, []);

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

export function Card({
  name,
  children,
}: {
  name?: string;
  children: React.ReactNode;
}) {
  return (
    <li
      aria-label={name}
      className="rounded-lg bg-raised border border-line-strong p-4 space-y-3 text-xs"
    >
      {children}
    </li>
  );
}

/** Deletes after a second tap. */
export function ConfirmDelete({
  name,
  isBusy,
  blockedReason,
  warning,
  onDelete,
}: {
  name: string;
  isBusy: boolean;
  /** Set when it cannot be deleted now. */
  blockedReason?: string;
  /** What to know before the second tap. */
  warning?: string;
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
    <div className="flex flex-wrap items-center gap-2">
      {warning && <p className="w-full text-amber-300">{warning}</p>}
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

export function RenameForm({
  label,
  currentName,
  maxLength = 60,
  isBusy,
  onSave,
  onCancel,
}: {
  label: string;
  currentName: string;
  maxLength?: number;
  isBusy: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState<string>(currentName);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(name.trim());
      }}
      className="flex flex-wrap gap-2"
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label={label}
        required
        pattern=".*\S.*"
        title="Type a name"
        maxLength={maxLength}
        autoFocus
        className={`${fieldClass} flex-1 min-w-32`}
      />
      <button type="submit" disabled={isBusy} className={primaryClass}>
        Save
      </button>
      <button type="button" onClick={onCancel} className={buttonClass}>
        Cancel
      </button>
    </form>
  );
}

const iconButtonClass =
  "w-9 h-9 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-default";

/** Moves one entry of a list. The two that change places swap positions. */
export async function saveMove<T extends { sortOrder: number }>(
  list: T[],
  index: number,
  step: -1 | 1,
  save: (entry: T, sortOrder: number) => Promise<unknown>,
) {
  const order = [...list];
  [order[index], order[index + step]] = [order[index + step], order[index]];
  const isNumbered = list.every(
    ({ sortOrder }, i) => i === 0 || sortOrder > list[i - 1].sortOrder,
  );
  if (isNumbered) {
    await save(list[index], list[index + step].sortOrder);
    await save(list[index + step], list[index].sortOrder);
    return;
  }
  // Entries that share a position cannot swap, so all are numbered again.
  for (const [sortOrder, entry] of order.entries()) {
    if (entry.sortOrder !== sortOrder) await save(entry, sortOrder);
  }
}

export const MoveButtons = ({
  name,
  isBusy,
  isFirst,
  isLast,
  onMove,
}: {
  name: string;
  isBusy: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (step: -1 | 1) => void;
}) => (
  <>
    <button
      type="button"
      disabled={isBusy || isFirst}
      onClick={() => onMove(-1)}
      aria-label={`Move ${name} up`}
      className={iconButtonClass}
    >
      <ArrowUp size={14} />
    </button>
    <button
      type="button"
      disabled={isBusy || isLast}
      onClick={() => onMove(1)}
      aria-label={`Move ${name} down`}
      className={iconButtonClass}
    >
      <ArrowDown size={14} />
    </button>
  </>
);

/** How often to look whether a shown code was used. */
const CODE_CHECK_MS = 5_000;

export function useCodeCheck(isCodeShown: boolean, reload: () => void) {
  useEffect(() => {
    if (!isCodeShown) return;
    const timer = setInterval(reload, CODE_CHECK_MS);
    return () => clearInterval(timer);
  }, [isCodeShown, reload]);
}

/** A code that is shown once, and what to do with it. */
export function OneTimeCode({
  code,
  invitation,
  children,
}: {
  code: string;
  /** A message to send to the person who needs the code. */
  invitation?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-line-strong bg-panel p-4 space-y-2">
      <p
        data-testid="connection-code"
        className="font-mono text-2xl font-bold tracking-widest select-text"
      >
        {code}
      </p>
      <p className="text-zinc-300">{children}</p>
      {invitation && <SendButton text={invitation} />}
    </div>
  );
}

/** Opens the phone's own share menu, or copies the text where there is none. */
function SendButton({ text }: { text: string }) {
  const [note, setNote] = useState<string | null>(null);
  const canShare = typeof navigator.share === "function";

  const handleClick = async () => {
    setNote(null);
    try {
      if (canShare) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        setNote("Copied. Paste it in a message to them.");
      }
    } catch (cause) {
      // Closing the share menu is not a problem.
      if ((cause as Error).name === "AbortError") return;
      setNote("That did not work. Write the code down instead.");
    }
  };

  const Icon = canShare ? Share2 : note ? Check : Copy;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`${primaryClass} flex items-center gap-1.5`}
      >
        <Icon size={14} />
        {canShare ? "Send invitation" : "Copy invitation"}
      </button>
      {note && <p role="status" className="text-zinc-300">{note}</p>}
    </div>
  );
}

/** A page of this POS, to open on another device. */
export const Address = ({ path }: { path: string }) => (
  <span className="font-semibold break-all select-text">
    {window.location.host}
    {path}
  </span>
);

export const describeTime = (time: string) =>
  new Date(time).toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
