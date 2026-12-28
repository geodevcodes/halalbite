"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleCheck,
  Copy,
  Pencil,
  Share2,
  Trash2,
} from "lucide-react";
import { displayFont } from "@/components/brand/font";
import { ApiError } from "@/lib/catalog/api";
import { syncCatalog, WrongRestaurantError } from "@/lib/catalog/sync";
import type { ManagerApi } from "@/lib/manager/api";

export interface SectionProps {
  api: ManagerApi;
  /** The server no longer accepts this sign-in. */
  onExpired: () => void;
}

export const fieldClass =
  "h-11 px-3.5 rounded-lg border border-zinc-700 bg-panel text-sm text-ink placeholder-zinc-500 focus:outline-none focus:border-orange-500 select-text";
const anyButton =
  "h-11 px-4 rounded-lg text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors";
export const buttonClass = `${anyButton} bg-zinc-800 hover:bg-zinc-700 font-semibold`;
export const primaryClass = `${anyButton} bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold`;
/** A small action in a row, drawn as a picture only. */
const rowIconClass =
  "size-10 shrink-0 rounded-lg text-zinc-400 hover:text-ink hover:bg-control-strong flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-zinc-400 transition-colors";
/** A form or a group of facts on its own surface. */
export const panelClass =
  "rounded-xl bg-raised border border-line-strong p-4 sm:p-5 text-sm";
export const listClass =
  "rounded-xl bg-raised border border-line-strong divide-y divide-line-strong text-sm";
export const labelClass = "flex flex-col gap-1.5 text-[13px] text-zinc-400";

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

/**
 * Shows another part of the manager page, keeping the sign-in. The browser's
 * back button returns to the part before it instead of leaving the page.
 */
export function openManagerTab(tab: string, isFromList = false) {
  window.history.pushState({ isFromList }, "", `/manager?tab=${tab}`);
  window.scrollTo(0, 0);
}

/** On phones, back to the list of all parts. */
export function openManagerList() {
  if (window.history.state?.isFromList) window.history.back();
  else window.history.replaceState(null, "", "/manager");
}

/** Tells the page that something changed on the server. */
export const ManagerChanged = createContext<() => void>(() => {});

/** Loads a list from the server, and again after every change. */
export function useServerData<T>(
  load: () => Promise<T>,
  onExpired: () => void,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [attempt, setAttempt] = useState<number>(0);
  const notifyChanged = useContext(ManagerChanged);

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
      notifyChanged();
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
    <section aria-label={title} className="space-y-4">
      <div className="space-y-1.5 pb-1">
        <h2 className={`${displayFont.className} text-2xl sm:text-3xl tracking-tight`}>
          {title}
        </h2>
        <p className="max-w-2xl text-sm text-zinc-400 text-pretty">{hint}</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {error && onRetry && (
        <button type="button" onClick={onRetry} className={buttonClass}>
          Try again
        </button>
      )}
      {isLoading
        ? !error && <p className="text-sm text-zinc-400">Loading...</p>
        : emptyText && (
            <p className={`${panelClass} flex items-center gap-3 font-semibold`}>
              <CircleCheck size={20} className="shrink-0 text-emerald-400" aria-hidden />
              {emptyText}
            </p>
          )}
      {children}
    </section>
  );
}

/** Says what is missing and what to do about it. */
export const EmptyNote = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-xl border border-dashed border-line-bold px-6 py-10 text-center text-sm text-zinc-400 space-y-4">
    {children}
  </div>
);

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
      className={`${panelClass} space-y-3`}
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
        title={blockedReason ?? "Delete"}
        onClick={() => setIsAsking(true)}
        aria-label={`Delete ${name}`}
        className={rowIconClass}
      >
        <Trash2 size={18} aria-hidden />
      </button>
    );
  }
  return (
    <div className="w-full flex flex-wrap items-center justify-end gap-2 pt-1">
      <p className="flex-1 min-w-full sm:min-w-60 text-amber-300">
        {warning ?? `Delete ${name}?`}
      </p>
      <button
        type="button"
        disabled={isBusy}
        onClick={async () => {
          if (!(await onDelete())) setIsAsking(false);
        }}
        className={`${anyButton} bg-red-700 hover:bg-red-600 text-white font-semibold`}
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

/** Opens the form for one entry of a list. */
export const EditButton = ({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className={rowIconClass}
  >
    <Pencil size={18} aria-hidden />
  </button>
);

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
      title="Move up"
      className={rowIconClass}
    >
      <ArrowUp size={18} />
    </button>
    <button
      type="button"
      disabled={isBusy || isLast}
      onClick={() => onMove(1)}
      aria-label={`Move ${name} down`}
      title="Move down"
      className={rowIconClass}
    >
      <ArrowDown size={18} />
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
    <div className="rounded-lg border border-line-strong bg-panel p-4 space-y-3">
      <p
        data-testid="connection-code"
        className="font-mono text-3xl font-bold tracking-widest select-text"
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
        className={primaryClass}
      >
        <Icon size={16} />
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
