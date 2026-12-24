import { DAY_MS, type ReportRange } from "./sales-report";

/** What the server gives at most. */
export const MAX_DAYS = 31;

/**
 * The days a report covers, by this device's clock: that many days up to now,
 * or two dates such as "2026-12-01/2026-12-24", both included.
 */
export type Period = number | "yesterday" | "month" | `${string}/${string}`;

const startOfDay = (time: number, plusDays = 0) => {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + plusDays);
  return day.getTime();
};

/** The value of a date field for a time. */
export function toDateValue(time: number): string {
  const day = new Date(time);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

function fromDateValue(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).getTime();
}

/** Whole days, but never past now. */
function rangeBetween(first: number, last: number, now: number): ReportRange {
  const end = startOfDay(last, 1);
  return {
    from: first,
    // Never empty, not even at midnight.
    to: Math.max(first + 1, Math.min(end, now)),
    days: Math.round((end - first) / DAY_MS),
  };
}

export function rangeOf(period: Period, now = Date.now()): ReportRange {
  const today = startOfDay(now);
  if (typeof period === "number") {
    return rangeBetween(startOfDay(now, 1 - period), today, now);
  }
  if (period === "yesterday") {
    const yesterday = startOfDay(now, -1);
    return rangeBetween(yesterday, yesterday, now);
  }
  if (period === "month") {
    const first = new Date(today);
    first.setDate(1);
    return rangeBetween(first.getTime(), today, now);
  }
  const [first, last] = period.split("/").map(fromDateValue);
  return rangeBetween(first, last, now);
}

/** Why two dates cannot be shown, or null if they can. */
export function checkDates(
  first: string,
  last: string,
  now = Date.now(),
): string | null {
  if (!first || !last) return "Choose both dates.";
  if (first > last) return "The first date must come before the last.";
  if (last > toDateValue(now)) return "The dates cannot be in the future.";
  if (rangeOf(`${first}/${last}`, now).days > MAX_DAYS) {
    return `Choose at most ${MAX_DAYS} days.`;
  }
  return null;
}

/** "24 Dec 2026", or the first and last day. */
export function describeRange({ from, to }: ReportRange): string {
  const day = (time: number) =>
    new Date(time).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const [first, last] = [day(from), day(to - 1)];
  return first === last ? first : `${first} - ${last}`;
}
