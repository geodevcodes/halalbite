"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, LogOut } from "lucide-react";
import { STAR } from "@/components/brand/BrandPanel";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useTerminal } from "@/lib/catalog/hooks";
import type { ManagerApi } from "@/lib/manager/api";
import { Cashiers } from "./Cashiers";
import { Categories } from "./Categories";
import { CustomerMenu } from "./CustomerMenu";
import { Devices } from "./Devices";
import { FlaggedSales } from "./FlaggedSales";
import { ManagerNav } from "./ManagerNav";
import { Managers } from "./Managers";
import { MyPin } from "./MyPin";
import { MenuItems } from "./MenuItems";
import { Settings } from "./Settings";
import { ManagerSignInForm, useManagerSession } from "./ManagerSignIn";
import { ManagerChanged, openManagerList, type SectionProps } from "./shared";
import { Stock } from "./Stock";
import { Tables } from "./Tables";
import { UncertainPayments } from "./UncertainPayments";

const DEFAULT_PART = "sales";

const PARTS: Record<string, React.ComponentType<SectionProps>> = {
  sales: FlaggedSales,
  payments: UncertainPayments,
  "menu-items": MenuItems,
  categories: Categories,
  stock: Stock,
  "customer-menu": CustomerMenu,
  tables: Tables,
  terminals: Devices,
  settings: Settings,
  cashiers: Cashiers,
  managers: Managers,
  "my-pin": MyPin,
};

const backClass =
  "size-10 rounded-lg bg-control hover:bg-control-strong text-zinc-300 hover:text-ink items-center justify-center transition-colors cursor-pointer";

/**
 * Puts right what terminals cannot decide on their own. It works on the server,
 * so it needs a connection and a manager's password every time. It opens on any
 * device, also a phone, and does not make that device a terminal.
 */
export function ManagerScreen() {
  const terminal = useTerminal();
  const { api, message, signIn, signOut, expire } = useManagerSession();
  const wanted = useSearchParams().get("tab") ?? "";
  const isAllowed =
    Object.hasOwn(PARTS, wanted) && (wanted !== "managers" || api?.isOwner);
  const part = isAllowed ? wanted : DEFAULT_PART;
  // Phones have no room for the menu next to a part, so they start with it.
  const isList = !isAllowed;

  return (
    <div className="works-on-phones min-h-dvh w-full bg-page text-ink flex flex-col select-none">
      <header className="sticky top-0 z-30 h-14 bg-panel border-b border-line px-3 sm:px-4 flex items-center gap-3 shrink-0">
        {api && !isList && (
          <button
            type="button"
            onClick={openManagerList}
            className={`${backClass} flex md:hidden`}
            aria-label="All manager tools"
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <Link
          href="/"
          className={`${backClass} ${api && !isList ? "hidden md:flex" : "flex"}`}
          title="Return to Dashboard Hub"
        >
          <ArrowLeft size={18} />
        </Link>
        <div className="min-w-0">
          <h1 className="text-base font-bold leading-tight">Manager</h1>
          {api && (
            <p
              className={`text-xs text-zinc-400 truncate ${terminal?.registration ? "max-md:hidden" : ""}`}
            >
              {api.restaurantName}
            </p>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-3 shrink-0">
          <ConnectionIndicator align="right" />
          <ThemeToggle />
          {api && (
            <button
              type="button"
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
              className="h-9 px-2.5 rounded-lg text-sm font-semibold text-zinc-300 hover:text-ink hover:bg-control flex items-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut size={16} aria-hidden />
              <span className="max-sm:hidden">Sign out</span>
            </button>
          )}
        </div>
      </header>

      {terminal && !api && (
        <main className="flex-1 bg-well p-4 sm:p-6 flex flex-col sm:justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- drawn, not a photo */}
          <img src={STAR} alt="" className="size-20 mx-auto mt-2 mb-5" />
          <div className="w-full sm:pb-16">
            <ManagerSignInForm
              message={message}
              isOwnDevice={!terminal.registration}
              onSignedIn={signIn}
            />
          </div>
        </main>
      )}
      {api && <Parts api={api} part={part} isList={isList} onExpired={expire} />}
    </div>
  );
}

function Parts({
  api,
  part,
  isList,
  onExpired,
}: SectionProps & { part: string; isList: boolean }) {
  const { counts, refresh } = useCounts(api);
  const Content = PARTS[part];
  return (
    <ManagerChanged value={refresh}>
      <div className="flex-1 bg-well flex flex-col md:flex-row">
        <ManagerNav
          current={part}
          isList={isList}
          isOwner={api.isOwner}
          counts={counts}
        />
        <main
          className={`${isList ? "max-md:hidden" : ""} flex-1 min-w-0 p-4 pb-12 sm:p-6 lg:p-10`}
        >
          <div className="max-w-4xl mx-auto">
            <Content key={part} api={api} onExpired={onExpired} />
          </div>
        </main>
      </div>
    </ManagerChanged>
  );
}

/** How many things wait for the manager. The parts themselves show problems. */
function useCounts(api: ManagerApi) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const refresh = useCallback(() => {
    const count = (id: string, load: Promise<unknown[]>) =>
      load.then(
        ({ length }) => setCounts((current) => ({ ...current, [id]: length })),
        () => {},
      );
    void count("sales", api.flaggedSales());
    void count("payments", api.uncertainPayments());
    void count(
      "tables",
      api
        .tableConflicts()
        .then((all) => all.filter(({ status }) => status === "OPEN")),
    );
  }, [api]);
  useEffect(refresh, [refresh]);
  return { counts, refresh };
}
