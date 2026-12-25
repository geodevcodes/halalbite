"use client";

import { useState, type FormEvent } from "react";
import {
  buttonClass,
  fieldClass,
  primaryClass,
} from "@/components/manager/shared";
import { toMinor } from "@/lib/orders/totals";
import { formatMoney } from "@/lib/receipts/receipt";

export interface Count {
  openingMinor: number;
  countedMinor: number;
  note: string;
}

export function AmountField({
  name,
  label,
  autoFocus,
}: {
  name: string;
  label: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="block space-y-1 text-[11px] text-zinc-400">
      <span>{label}</span>
      <input
        name={name}
        type="number"
        inputMode="decimal"
        min={0}
        max={1_000_000_000}
        step="0.01"
        required
        autoFocus={autoFocus}
        autoComplete="off"
        className={`${fieldClass} w-full h-11! text-base! font-mono`}
      />
    </label>
  );
}

/**
 * Counting a drawer. What should be in it is not shown here, and the count is
 * repeated before it is final, because it cannot be changed afterwards.
 */
export function CountForm({
  cashierName,
  openingMinor,
  currency,
  onCount,
  onCancel,
}: {
  cashierName: string;
  /** Null when nobody entered it yet. */
  openingMinor: number | null;
  currency: string;
  /** Returns why it did not work, or null. */
  onCount: (count: Count) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [count, setCount] = useState<Count | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setError(null);
    setCount({
      openingMinor: openingMinor ?? toMinor(Number(values.get("opening"))),
      countedMinor: toMinor(Number(values.get("counted"))),
      note: String(values.get("note")).trim(),
    });
  };

  const handleConfirm = async () => {
    if (!count) return;
    setIsSaving(true);
    const problem = await onCount(count);
    setIsSaving(false);
    setError(problem);
    if (problem) setCount(null);
  };

  return (
    <section
      aria-label={`Count the drawer of ${cashierName}`}
      className="max-w-md rounded-xl bg-card border border-line-strong p-5 space-y-4 text-xs"
    >
      {/* Hidden, not removed, so that going back keeps what was typed. */}
      <form onSubmit={handleSubmit} hidden={count !== null} className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold">Count the cash</h3>
          <p className="text-zinc-400">
            Count every note and coin in the drawer, also the cash it started
            with. Card and transfer sales are not part of this.
          </p>
        </div>
        {openingMinor === null && (
          <AmountField
            name="opening"
            label="Cash in the drawer at the start (0 if it was empty)"
            autoFocus
          />
        )}
        <AmountField
          name="counted"
          label="Cash in the drawer now"
          autoFocus={openingMinor !== null}
        />
        <label className="block space-y-1 text-[11px] text-zinc-400">
          <span>Note (optional), such as cash taken out for shopping</span>
          <input
            name="note"
            maxLength={300}
            autoComplete="off"
            className={`${fieldClass} w-full`}
          />
        </label>
        {error && (
          <p role="alert" className="text-red-400">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="submit" className={primaryClass}>
            Continue
          </button>
          <button type="button" onClick={onCancel} className={buttonClass}>
            Cancel
          </button>
        </div>
      </form>
      {count && (
        <div className="space-y-4">
          <p className="text-sm">
            You counted{" "}
            <strong className="font-mono">
              {formatMoney(count.countedMinor, currency)}
            </strong>
            {openingMinor === null && (
              <>
                {" "}
                and the drawer started with{" "}
                <strong className="font-mono">
                  {formatMoney(count.openingMinor, currency)}
                </strong>
              </>
            )}
            . Is that right?
          </p>
          <p className="text-zinc-400">
            This closes the drawer. The count cannot be changed afterwards.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isSaving}
              className={primaryClass}
            >
              {isSaving ? "Saving..." : "Yes, close the drawer"}
            </button>
            <button
              type="button"
              onClick={() => setCount(null)}
              disabled={isSaving}
              className={buttonClass}
            >
              Count again
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
