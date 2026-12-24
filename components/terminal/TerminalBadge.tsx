"use client";

import Link from "next/link";
import { useTerminal } from "@/lib/catalog/hooks";

/** Warns when this browser has no restaurant, or can no longer be updated. */
export function TerminalBadge() {
  const terminal = useTerminal();
  if (!terminal) return null;
  const { registration } = terminal;
  if (registration && !registration.isRevoked) return null;

  return (
    <Link
      href="/terminal"
      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 whitespace-nowrap"
    >
      {registration ? "Reconnect terminal" : "Not connected"}
    </Link>
  );
}
