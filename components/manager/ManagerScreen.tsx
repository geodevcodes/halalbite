"use client";

import React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { useTerminal } from "@/lib/catalog/hooks";
import { Cashiers } from "./Cashiers";
import { Categories } from "./Categories";
import { CustomerMenu } from "./CustomerMenu";
import { Devices } from "./Devices";
import { FlaggedSales } from "./FlaggedSales";
import { Managers } from "./Managers";
import { MyPin } from "./MyPin";
import { MenuItems } from "./MenuItems";
import { Settings } from "./Settings";
import { ManagerSignInForm, useManagerSession } from "./ManagerSignIn";
import { openManagerTab } from "./shared";
import { Stock } from "./Stock";
import { Tables } from "./Tables";
import { UncertainPayments } from "./UncertainPayments";
import { ThemeToggle } from "@/components/ThemeToggle";

const TABS = [
  { id: "sales", name: "Flagged sales", Content: FlaggedSales },
  { id: "payments", name: "Payments", Content: UncertainPayments },
  { id: "tables", name: "Tables", Content: Tables },
  { id: "menu-items", name: "Menu items", Content: MenuItems },
  { id: "categories", name: "Categories", Content: Categories },
  { id: "customer-menu", name: "Customer menu", Content: CustomerMenu },
  { id: "stock", name: "Stock", Content: Stock },
  { id: "cashiers", name: "Cashiers", Content: Cashiers },
  { id: "managers", name: "Managers", Content: Managers, isOwnerOnly: true },
  { id: "terminals", name: "Terminals", Content: Devices },
  { id: "my-pin", name: "My PIN", Content: MyPin },
  { id: "settings", name: "Settings", Content: Settings },
];

/**
 * Puts right what terminals cannot decide on their own. It works on the server,
 * so it needs a connection and a manager's password every time. It opens on any
 * device, also a phone, and does not make that device a terminal.
 */
export function ManagerScreen() {
  const terminal = useTerminal();
  const { api, message, signIn, signOut, expire } = useManagerSession();
  const wantedTab = useSearchParams().get("tab");
  const tabs = TABS.filter(({ isOwnerOnly }) => !isOwnerOnly || api?.isOwner);
  const { id: tab, Content } =
    tabs.find(({ id }) => id === wantedTab) ?? tabs[0];

  return (
    <div className="works-on-phones min-h-screen w-full bg-page text-ink flex flex-col select-none">
      <header className="h-14 bg-panel border-b border-line px-4 flex items-center gap-3 shrink-0">
        <Link
          href="/"
          className="w-8 h-8 rounded-md bg-control hover:bg-control-strong text-zinc-300 hover:text-ink flex items-center justify-center transition-colors"
          title="Return to Dashboard Hub"
        >
          <ArrowLeft size={16} />
        </Link>
        <div className="min-w-0">
          <h1 className="text-sm font-bold">Manager</h1>
          {api && !terminal?.registration && (
            <p className="text-xs text-zinc-400 truncate">{api.restaurantName}</p>
          )}
        </div>
        <div className="ml-auto flex items-center gap-3 shrink-0">
          <ConnectionIndicator align="right" />
          <ThemeToggle />
          {api && (
            <button
              type="button"
              onClick={signOut}
              className="text-xs font-semibold text-zinc-300 hover:text-ink cursor-pointer"
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 bg-well p-4 sm:p-6">
        {terminal && !api && (
          <ManagerSignInForm
            message={message}
            isOwnDevice={!terminal.registration}
            onSignedIn={signIn}
          />
        )}
        {api && (
          <div className="max-w-2xl mx-auto space-y-5">
            <nav className="flex flex-wrap gap-2" aria-label="Manager tools">
              {tabs.map(({ id, name }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => openManagerTab(id)}
                  className={`px-3.5 py-2 sm:py-1.5 rounded-[4px] text-xs cursor-pointer ${
                    tab === id
                      ? "border border-brand-deep text-ink bg-subtle font-semibold"
                      : "border border-transparent text-zinc-400 hover:text-ink"
                  }`}
                >
                  {name}
                </button>
              ))}
            </nav>
            <Content key={tab} api={api} onExpired={expire} />
          </div>
        )}
      </main>
    </div>
  );
}
