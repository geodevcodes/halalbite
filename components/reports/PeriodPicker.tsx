"use client";

import { useState } from "react";
import { fieldClass } from "@/components/manager/shared";
import {
  checkDates,
  rangeOf,
  toDateValue,
  type Period,
} from "@/lib/reports/period";

/** One choice out of a few. */
export function Pills<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  /** Value and text. */
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center bg-subtle border border-line-strong rounded-[4px] p-0.5 text-xs font-medium"
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`px-3 py-1 rounded-[3px] transition-all cursor-pointer whitespace-nowrap ${
            value === option
              ? "bg-brand-deep text-white font-semibold shadow-sm"
              : "text-zinc-400 hover:text-ink"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const PRESETS: [Period | "dates", string][] = [
  [1, "Today"],
  ["yesterday", "Yesterday"],
  [7, "7 days"],
  [30, "30 days"],
  ["month", "This month"],
  ["dates", "Dates"],
];

export function PeriodPicker({
  value,
  onChange,
}: {
  value: Period;
  onChange: (period: Period) => void;
}) {
  /** Set while two dates are being chosen; they may not be valid yet. */
  const [dates, setDates] = useState<{ first: string; last: string } | null>(
    null,
  );
  const problem = dates && checkDates(dates.first, dates.last);

  const choose = (option: Period | "dates") => {
    if (option !== "dates") {
      setDates(null);
      onChange(option);
      return;
    }
    if (dates) return;
    // Starts with the days on the screen, so nothing changes yet.
    const { from, to } = rangeOf(value);
    changeDates({ first: toDateValue(from), last: toDateValue(to - 1) });
  };

  const changeDates = (next: { first: string; last: string }) => {
    setDates(next);
    if (!checkDates(next.first, next.last)) {
      onChange(`${next.first}/${next.last}`);
    }
  };

  const today = toDateValue(rangeOf(1).from);
  return (
    <>
      <Pills
        label="Period"
        value={dates ? "dates" : value}
        options={PRESETS}
        onChange={choose}
      />
      {dates && (
        <div className="flex flex-wrap items-center gap-2 text-zinc-400">
          <input
            type="date"
            aria-label="First day"
            value={dates.first}
            max={today}
            onChange={(e) => changeDates({ ...dates, first: e.target.value })}
            className={`${fieldClass} scheme-dark light:scheme-light`}
          />
          <span>to</span>
          <input
            type="date"
            aria-label="Last day"
            value={dates.last}
            max={today}
            onChange={(e) => changeDates({ ...dates, last: e.target.value })}
            className={`${fieldClass} scheme-dark light:scheme-light`}
          />
          {problem && (
            <span role="alert" className="text-amber-300">
              {problem}
            </span>
          )}
        </div>
      )}
    </>
  );
}
