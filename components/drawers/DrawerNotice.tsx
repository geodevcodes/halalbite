"use client";

import Link from "next/link";
import { Banknote } from "lucide-react";
import { useOwnDrawer } from "@/lib/drawers/hooks";
import { formatTime } from "./format";

/** Reminds a cashier of the two moments their cash drawer needs them. */
export function DrawerNotice() {
  const own = useOwnDrawer();
  if (!own) return null;
  const { drawer } = own;
  const isStarted = drawer !== null && drawer.openingMinor !== null;
  return (
    <section
      aria-label="Your cash drawer"
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-panel px-4 py-3 text-xs ${
        isStarted ? "border-line-strong" : "border-amber-500/40"
      }`}
    >
      <Banknote
        size={18}
        className={isStarted ? "text-emerald-400" : "text-amber-300"}
      />
      <p className="flex-1 min-w-52">
        {isStarted
          ? `Your cash drawer is open since ${formatTime(drawer.openedAt)}. Count it at the end of your shift.`
          : "Starting your shift? Enter the cash that is in your drawer."}
      </p>
      <Link
        href="/x-report"
        className="font-bold text-orange-400 hover:text-orange-300"
      >
        {isStarted ? "Count my drawer" : "Start my drawer"}
      </Link>
    </section>
  );
}
