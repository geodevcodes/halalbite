"use client";

import React from "react";
import {
  Armchair,
  ChevronRight,
  CreditCard,
  Flag,
  KeyRound,
  LayoutList,
  type LucideIcon,
  Package,
  QrCode,
  Settings2,
  ShieldCheck,
  TabletSmartphone,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { openManagerTab } from "./shared";

interface NavEntry {
  id: string;
  name: string;
  icon: LucideIcon;
  isOwnerOnly?: boolean;
}

export const NAV_GROUPS: { name: string; entries: NavEntry[] }[] = [
  {
    name: "To check",
    entries: [
      { id: "sales", name: "Flagged sales", icon: Flag },
      { id: "payments", name: "Payments", icon: CreditCard },
    ],
  },
  {
    name: "Menu",
    entries: [
      { id: "menu-items", name: "Menu items", icon: UtensilsCrossed },
      { id: "categories", name: "Categories", icon: LayoutList },
      { id: "stock", name: "Stock", icon: Package },
      { id: "customer-menu", name: "Customer menu", icon: QrCode },
    ],
  },
  {
    name: "Restaurant",
    entries: [
      { id: "tables", name: "Tables", icon: Armchair },
      { id: "terminals", name: "Terminals", icon: TabletSmartphone },
      { id: "settings", name: "Settings", icon: Settings2 },
    ],
  },
  {
    name: "People",
    entries: [
      { id: "cashiers", name: "Cashiers", icon: Users },
      { id: "managers", name: "Managers", icon: ShieldCheck, isOwnerOnly: true },
      { id: "my-pin", name: "My PIN", icon: KeyRound },
    ],
  },
];

/**
 * Every part of the manager page: a menu at the side, and on phones a list
 * that makes room for the part that was chosen.
 */
export function ManagerNav({
  current,
  isList,
  isOwner,
  counts,
}: {
  current: string;
  /** Nothing was chosen yet, so phones show the list. */
  isList: boolean;
  isOwner: boolean;
  /** How many things need the manager, by part. */
  counts: Record<string, number>;
}) {
  return (
    <nav
      aria-label="Manager tools"
      className={`${isList ? "flex" : "hidden"} md:flex flex-col gap-6 p-4 md:p-3 md:w-56 lg:w-64 shrink-0 md:sticky md:top-14 md:self-start md:h-[calc(100dvh-3.5rem)] md:overflow-y-auto md:bg-panel md:border-r border-line`}
    >
      {NAV_GROUPS.map(({ name: group, entries }) => (
        <div key={group} role="group" aria-label={group}>
          <p className="px-1 md:px-3 pb-2 md:pb-1 text-[13px] text-zinc-400">{group}</p>
          <div className="max-md:rounded-xl max-md:bg-raised max-md:border max-md:border-line-strong max-md:divide-y divide-line-strong max-md:overflow-hidden md:space-y-0.5">
            {entries
              .filter((entry) => isOwner || !entry.isOwnerOnly)
              .map(({ id, name, icon: Icon }) => {
                // Phones never show the list and a part together.
                const isCurrent = id === current;
                const count = counts[id] ?? 0;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={isCurrent && !isList ? "page" : undefined}
                    aria-description={count > 0 ? `${count} to check` : undefined}
                    onClick={() => openManagerTab(id, isList)}
                    className={`w-full flex items-center gap-3 px-4 md:px-3 h-13 md:h-10 md:rounded-lg text-left text-[15px] md:text-sm cursor-pointer transition-colors ${
                      isCurrent
                        ? "text-ink md:bg-brand-soft-strong md:font-semibold"
                        : "text-ink md:text-zinc-300 hover:text-ink hover:bg-control"
                    }`}
                  >
                    <Icon
                      size={18}
                      className={`shrink-0 ${isCurrent ? "text-orange-400" : "text-orange-400 md:text-zinc-400"}`}
                      aria-hidden
                    />
                    <span className="flex-1">{name}</span>
                    {count > 0 && (
                      <span
                        aria-hidden
                        className="min-w-6 px-1.5 h-6 rounded-full bg-orange-600 text-white text-xs font-bold tabular-nums flex items-center justify-center"
                      >
                        {count}
                      </span>
                    )}
                    <ChevronRight
                      size={18}
                      className="md:hidden shrink-0 text-zinc-500"
                      aria-hidden
                    />
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </nav>
  );
}
