import type { ReactNode } from "react";

export const formatTime = (time: number) =>
  new Date(time).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** What a difference means: "Correct", "Short ₦200.00" or "Over ₦200.00". */
export function describeDifference(
  minor: number,
  money: (minor: number) => string,
): string {
  if (minor === 0) return "Correct";
  return `${minor < 0 ? "Short" : "Over"} ${money(Math.abs(minor))}`;
}

export function Difference({
  minor,
  money,
}: {
  minor: number | null;
  money: (minor: number) => string;
}): ReactNode {
  if (minor === null) return <span className="text-zinc-400">Not counted</span>;
  const color =
    minor === 0
      ? "text-emerald-400"
      : minor < 0
        ? "text-red-400"
        : "text-amber-300";
  return <span className={color}>{describeDifference(minor, money)}</span>;
}
