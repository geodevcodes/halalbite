"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { describeError } from "@/components/manager/shared";
import { buttonClass, primaryClass } from "@/components/reports/styles";
import { Panel } from "@/components/reports/parts";
import { ReportPage, useReportScope } from "@/components/reports/ReportPage";
import { ApiError } from "@/lib/catalog/api";
import { db } from "@/lib/db/pos-db";
import { useCurrentDay } from "@/lib/drawers/hooks";
import type { CurrentDay, ManagerApi, ZReport } from "@/lib/manager/api";
import { printPaper } from "@/lib/receipts/print";
import { formatMoney } from "@/lib/receipts/receipt";
import type { DrawerLine } from "@/lib/reports/day-report";
import { useSalesSync } from "@/lib/sync/hooks";
import { CountForm } from "./CountForm";
import { DayReportPaper } from "./DayReportPaper";
import { DayReportView } from "./DayReportView";
import { Difference, formatTime } from "./format";

const TEXTS = {
  restaurant: "Whole restaurant",
  terminalHint: "",
  restaurantHint: "What the server has received from every terminal",
};

/** Closes the day: all counted drawers together, numbered and kept. */
export function ZReportScreen() {
  const scope = useReportScope("restaurant");
  const { api, handleError } = scope;
  const day = useCurrentDay(api, handleError);
  const terminal = useLiveQuery(async () => ({
    record: await db.terminal.get("current"),
    currency: (await db.settings.get("current"))?.currency ?? "NGN",
  }));
  const currency = terminal?.currency ?? "NGN";
  const [shown, setShown] = useState<ZReport | null>(null);
  const [past, setPast] = useState<{
    api: ManagerApi;
    reports: ZReport[];
    hasMore: boolean;
  } | null>(null);

  const loadPast = useCallback(
    async (before?: number) => {
      if (!api) return;
      try {
        const page = await api.zReports(before);
        setPast((known) => ({
          api,
          reports: before
            ? [...(known?.reports ?? []), ...page.reports]
            : page.reports,
          hasMore: page.hasMore,
        }));
      } catch (error) {
        handleError(error);
      }
    },
    [api, handleError],
  );
  useEffect(() => {
    // Not directly, so that nothing is set while the effect runs.
    const timer = setTimeout(() => void loadPast(), 0);
    return () => clearTimeout(timer);
  }, [loadPast]);

  const refresh = async () => {
    await Promise.all([day.reload(), loadPast()]);
  };

  const print = (report: ZReport) =>
    printPaper(
      <DayReportPaper
        title={`Z Report ${report.number}`}
        report={report.report}
        currency={currency}
        restaurantName={terminal?.record?.restaurantName ?? ""}
        source={`All terminals, by ${report.createdByName}`}
        printedAt={Date.now()}
      />,
    );

  const reports = past?.api === api ? past : null;
  return (
    <ReportPage
      title="Z Report"
      purpose="cash drawers"
      scope={scope}
      isConnected={!terminal || terminal.record !== undefined}
      loadedAt={day.result?.loadedAt}
      onRefresh={refresh}
      onPrint={
        shown ? { label: "Print", action: () => print(shown) } : undefined
      }
      texts={TEXTS}
    >
      {shown ? (
        <section aria-label={`Z Report ${shown.number}`} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Z Report {shown.number}</h2>
              <p className="text-xs text-zinc-400">
                {formatTime(shown.report.from)} to {formatTime(shown.createdAt)}
                , made by {shown.createdByName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShown(null)}
              className={buttonClass}
            >
              Back to today
            </button>
          </div>
          <DayReportView
            report={shown.report}
            currency={currency}
            showsDrawers
          />
        </section>
      ) : api && day.result ? (
        <Today
          api={api}
          day={day.result.day}
          currency={currency}
          onChanged={refresh}
          onMade={(report) => {
            setShown(report);
            void refresh();
          }}
          onError={handleError}
        />
      ) : (
        !scope.error && (
          <p className="py-16 text-center text-xs text-zinc-400">Loading...</p>
        )
      )}

      {reports && reports.reports.length > 0 && (
        <Panel title="Earlier Z Reports">
          <ul className="divide-y divide-line text-xs">
            {reports.reports.map((report) => (
              <li key={report.id}>
                <button
                  type="button"
                  onClick={() => {
                    setShown(report);
                    window.scrollTo({ top: 0 });
                  }}
                  aria-label={`Open Z Report ${report.number}`}
                  className="w-full py-3 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-control rounded"
                >
                  <span>
                    <span className="block font-bold">
                      Z Report {report.number}
                    </span>
                    <span className="text-zinc-400">
                      {formatTime(report.createdAt)}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-mono font-bold">
                      {formatMoney(report.report.salesMinor, currency)}
                    </span>
                    <Difference
                      minor={report.report.differenceMinor}
                      money={(minor) => formatMoney(minor, currency)}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {reports.hasMore && (
            <button
              type="button"
              onClick={() => loadPast(reports.reports.at(-1)?.number)}
              className={buttonClass}
            >
              Show more
            </button>
          )}
        </Panel>
      )}
    </ReportPage>
  );
}

const drawersText = (count: number) =>
  `${count} ${count === 1 ? "drawer" : "drawers"}`;

function Today({
  api,
  day,
  currency,
  onChanged,
  onMade,
  onError,
}: {
  api: ManagerApi;
  day: CurrentDay;
  currency: string;
  onChanged: () => Promise<void>;
  onMade: (report: ZReport) => void;
  onError: (error: unknown) => void;
}) {
  const sales = useSalesSync();
  // Kept until a report is made: trying again cannot make a second one.
  const [requestId] = useState<string>(() => crypto.randomUUID());
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const [isMaking, setIsMaking] = useState<boolean>(false);
  const { z, x, nextNumber } = day;
  const open = x.drawers.filter((drawer) => drawer.countedMinor === null);
  const unsent = (sales?.waitingCount ?? 0) + (sales?.failed.length ?? 0);

  const make = async () => {
    setIsMaking(true);
    try {
      onMade(
        await api.makeZReport(
          requestId,
          z.drawers.map((drawer) => drawer.id),
        ),
      );
    } catch (error) {
      onError(error);
      setIsMaking(false);
      setIsAsking(false);
      await onChanged();
    }
  };

  return (
    <div className="space-y-4">
      <section
        aria-label="Close the day"
        className="rounded-xl bg-card border border-line-strong p-5 space-y-3 text-xs"
      >
        <h2 className="text-sm font-bold">Close the day</h2>
        <p className="text-zinc-400">
          {z.drawers.length === 0
            ? "Every cashier first counts their own drawer, under X Report. Then you can close the day here."
            : `Z Report ${nextNumber} adds up ${drawersText(z.drawers.length)} and starts the next day at zero.`}
        </p>
        {open.length > 0 && z.drawers.length > 0 && (
          <p className="text-amber-300">
            {open.length === 1
              ? "1 drawer is still open. Its sales wait for the next Z Report."
              : `${open.length} drawers are still open. Their sales wait for the next Z Report.`}
          </p>
        )}
        {unsent > 0 && (
          <p className="text-amber-300">
            This terminal has sales or counts that the server does not have yet.
            Wait until they are sent, then refresh.
          </p>
        )}
        {isAsking ? (
          <div className="space-y-3">
            <p className="font-bold">
              Close {drawersText(z.drawers.length)} with Z Report {nextNumber}?
              This cannot be undone.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={make}
                disabled={isMaking}
                className={primaryClass}
              >
                {isMaking ? "Closing..." : "Yes, close the day"}
              </button>
              <button
                type="button"
                onClick={() => setIsAsking(false)}
                disabled={isMaking}
                className={buttonClass}
              >
                Not yet
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsAsking(true)}
            disabled={z.drawers.length === 0}
            className={primaryClass}
          >
            Make Z Report {nextNumber}
          </button>
        )}
      </section>

      {open.length > 0 && (
        <Panel
          title="Drawers that are still open"
          hint="The cashier counts theirs on their own terminal, under X Report."
        >
          <ul className="divide-y divide-line text-xs">
            {open.map((drawer) => (
              <OpenDrawer
                key={drawer.id}
                api={api}
                drawer={drawer}
                currency={currency}
                onCounted={onChanged}
                onExpired={onError}
              />
            ))}
          </ul>
        </Panel>
      )}

      {z.drawers.length > 0 && (
        <DayReportView report={z} currency={currency} showsDrawers />
      )}
    </div>
  );
}

function OpenDrawer({
  api,
  drawer,
  currency,
  onCounted,
  onExpired,
}: {
  api: ManagerApi;
  drawer: DrawerLine;
  currency: string;
  onCounted: () => Promise<void>;
  onExpired: (error: unknown) => void;
}) {
  const [isCounting, setIsCounting] = useState<boolean>(false);
  return (
    <li aria-label={`Drawer of ${drawer.cashierName}`} className="py-3 space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-bold">{drawer.cashierName}</p>
          <p className="text-zinc-400">
            {drawer.deviceName}, open since {formatTime(drawer.openedAt)}, sales{" "}
            {formatMoney(drawer.salesMinor, currency)}
          </p>
        </div>
        {!isCounting && (
          <button
            type="button"
            onClick={() => setIsCounting(true)}
            className={buttonClass}
          >
            Count it here
          </button>
        )}
      </div>
      {isCounting && (
        <>
          <p className="text-amber-300">
            Only do this when {drawer.deviceName} is broken or lost, or the
            cashier cannot do it. Sales that terminal has not sent are missing
            here.
          </p>
          <CountForm
            cashierName={drawer.cashierName}
            openingMinor={drawer.openingMinor}
            currency={currency}
            onCancel={() => setIsCounting(false)}
            onCount={async (count) => {
              try {
                await api.countDrawer(drawer.id, count);
              } catch (error) {
                if (error instanceof ApiError && error.status === 401) {
                  onExpired(error);
                }
                return describeError(error);
              }
              await onCounted();
              return null;
            }}
          />
        </>
      )}
    </li>
  );
}
