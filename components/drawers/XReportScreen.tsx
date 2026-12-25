"use client";

import { useState, type FormEvent } from "react";
import { Printer } from "lucide-react";
import { buttonClass, primaryClass } from "@/components/manager/shared";
import { Panel } from "@/components/reports/parts";
import { ReportPage, useReportScope } from "@/components/reports/ReportPage";
import { db, type LocalDrawer } from "@/lib/db/pos-db";
import { useCurrentDay, useTerminalDrawers } from "@/lib/drawers/hooks";
import { closeDrawer, startDrawer } from "@/lib/drawers/store";
import { OrderError } from "@/lib/orders/store";
import { toMinor } from "@/lib/orders/totals";
import { printPaper } from "@/lib/receipts/print";
import { formatMoney } from "@/lib/receipts/receipt";
import type { DayReport } from "@/lib/reports/day-report";
import { syncSales } from "@/lib/sync/run";
import { AmountField, CountForm } from "./CountForm";
import { DayReportPaper } from "./DayReportPaper";
import { DayReportView } from "./DayReportView";
import { Difference, formatTime } from "./format";

const TEXTS = {
  terminal: "My drawer",
  restaurant: "Whole restaurant",
  terminalHint:
    "Your own sales and cash on this terminal. Looking at it changes nothing.",
  restaurantHint:
    "Every drawer since the last Z Report, as the server has received it",
};

type TerminalDrawers = NonNullable<ReturnType<typeof useTerminalDrawers>>;

function describeDrawerError(error: unknown): string {
  if (error instanceof OrderError) return error.message;
  console.error("The drawer could not be saved:", error);
  return "This was not saved. Please try again. If this continues, the device may be out of storage.";
}

/** The day so far: the cashier's own drawer, or all of them for a manager. */
export function XReportScreen() {
  const scope = useReportScope();
  const local = useTerminalDrawers();
  const day = useCurrentDay(scope.api, scope.handleError);
  const isRestaurant = scope.scope === "restaurant";
  const report = isRestaurant ? day.result?.day.x : local?.own?.report;

  const print = (title: string, shown: DayReport, source: string) => {
    if (!local) return;
    printPaper(
      <DayReportPaper
        title={title}
        report={shown}
        currency={local.currency}
        restaurantName={local.terminal.restaurantName}
        source={source}
        printedAt={Date.now()}
      />,
    );
  };
  const sourceOf = (drawer: LocalDrawer) =>
    `${drawer.cashierName}, ${local?.terminal.deviceName}`;

  return (
    <ReportPage
      title="X Report"
      purpose="cash drawers"
      scope={scope}
      isConnected={local !== null}
      loadedAt={day.result?.loadedAt}
      onRefresh={day.reload}
      onPrint={{
        label: "Print",
        action:
          report && local
            ? () =>
                print(
                  "X Report",
                  report,
                  isRestaurant || !local.own
                    ? "All terminals"
                    : sourceOf(local.own.drawer),
                )
            : null,
      }}
      texts={TEXTS}
    >
      {isRestaurant ? (
        report && local ? (
          report.drawers.length + report.orderCount > 0 ? (
            <DayReportView
              report={report}
              currency={local.currency}
              showsDrawers
            />
          ) : (
            <p className="py-16 text-center text-xs text-zinc-400">
              No drawer has been used since the last Z Report.
            </p>
          )
        ) : (
          !scope.error && <Loading />
        )
      ) : local ? (
        <MyDrawer
          // Someone else's forms and results are not for the next cashier.
          key={local.cashier.id}
          {...local}
          onPrint={(drawer, shown) =>
            print("Drawer count", shown, sourceOf(drawer))
          }
        />
      ) : (
        <Loading />
      )}
    </ReportPage>
  );
}

const Loading = () => (
  <p className="py-16 text-center text-xs text-zinc-400">Loading...</p>
);

function MyDrawer({
  cashier,
  currency,
  own,
  others,
  counted,
  onPrint,
}: TerminalDrawers & {
  onPrint: (drawer: LocalDrawer, report: DayReport) => void;
}) {
  /** The drawer that is being counted. */
  const [countingId, setCountingId] = useState<string | null>(null);
  /** The one that was just counted. */
  const [resultId, setResultId] = useState<string | null>(null);
  const money = (minor: number) => formatMoney(minor, currency);
  const result = counted.find(({ drawer }) => drawer.localId === resultId);
  const earlier = counted.filter((entry) => entry !== result);

  const countForm = (drawer: LocalDrawer) => (
    <CountForm
      cashierName={drawer.cashierName}
      openingMinor={drawer.openingMinor}
      currency={currency}
      onCancel={() => setCountingId(null)}
      onCount={async (count) => {
        try {
          await closeDrawer(db, drawer.localId, count);
        } catch (error) {
          return describeDrawerError(error);
        }
        void syncSales();
        setCountingId(null);
        setResultId(drawer.localId);
        return null;
      }}
    />
  );
  const startCounting = (drawerId: string) => {
    setResultId(null);
    setCountingId(drawerId);
  };

  return (
    <div className="space-y-6">
      {result && (
        <section
          role="status"
          aria-label="Drawer counted"
          className="max-w-md rounded-xl bg-card border border-line-strong p-5 space-y-3 text-xs"
        >
          <h2 className="text-sm font-bold">
            {result.drawer.cashierName}&apos;s drawer is closed
          </h2>
          <p className="text-xl font-bold font-mono">
            <Difference
              minor={result.report.differenceMinor}
              money={money}
            />
          </p>
          <p className="text-zinc-400">
            Counted {money(result.report.countedMinor)}, and there should be{" "}
            {money(result.report.expectedMinor)}. A manager sees it in the Z
            Report.
          </p>
          <button
            type="button"
            onClick={() => onPrint(result.drawer, result.report)}
            className={primaryClass}
          >
            Print the count
          </button>
        </section>
      )}

      {own ? (
        <section aria-label="Your drawer" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">{cashier.name}&apos;s drawer</h2>
              <p className="text-xs text-zinc-400">
                Open since {formatTime(own.drawer.openedAt)}
              </p>
            </div>
            {countingId !== own.drawer.localId && (
              <button
                type="button"
                onClick={() => startCounting(own.drawer.localId)}
                className={primaryClass}
              >
                Count and close my drawer
              </button>
            )}
          </div>
          {countingId === own.drawer.localId ? (
            countForm(own.drawer)
          ) : (
            <>
              {own.drawer.openingMinor === null && (
                <StartForm hint="You started selling before the starting cash was entered. How much was in the drawer?" />
              )}
              <DayReportView
                report={own.report}
                currency={currency}
                showsDrawers={false}
              />
            </>
          )}
        </section>
      ) : (
        <StartForm hint="Count the cash that is in your drawer now, before your first sale. Enter 0 if it is empty." />
      )}

      {others.length > 0 && (
        <Panel
          title="Other open drawers here"
          hint="You can count these because you are a manager."
        >
          <ul className="divide-y divide-line text-xs">
            {others.map((drawer) => (
              <li
                key={drawer.localId}
                aria-label={`Drawer of ${drawer.cashierName}`}
                className="py-3 space-y-3"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-bold">{drawer.cashierName}</p>
                    <p className="text-zinc-400">
                      Open since {formatTime(drawer.openedAt)}
                    </p>
                  </div>
                  {countingId !== drawer.localId && (
                    <button
                      type="button"
                      onClick={() => startCounting(drawer.localId)}
                      className={buttonClass}
                    >
                      Count
                    </button>
                  )}
                </div>
                {countingId === drawer.localId && countForm(drawer)}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {earlier.length > 0 && (
        <Panel title="Earlier counts" hint="The last ones on this terminal.">
          <ul className="divide-y divide-line text-xs">
            {earlier.map(({ drawer, report }) => (
              <li
                key={drawer.localId}
                className="py-2.5 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="font-medium">{drawer.cashierName}</p>
                  <p className="text-zinc-400">
                    {formatTime(drawer.closed?.at ?? drawer.updatedAt)}, sales{" "}
                    {money(report.salesMinor)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Difference minor={report.differenceMinor} money={money} />
                  <button
                    type="button"
                    onClick={() => onPrint(drawer, report)}
                    aria-label={`Print the count of ${drawer.cashierName}`}
                    title="Print"
                    className={buttonClass}
                  >
                    <Printer size={13} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function StartForm({ hint }: { hint: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = new FormData(event.currentTarget).get("opening");
    setError(null);
    setIsSaving(true);
    try {
      await startDrawer(db, toMinor(Number(amount)));
      void syncSales();
    } catch (cause) {
      setError(describeDrawerError(cause));
    }
    setIsSaving(false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Start your drawer"
      className="max-w-md rounded-xl bg-card border border-line-strong p-5 space-y-4 text-xs"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-bold">Cash at the start</h2>
        <p className="text-zinc-400">{hint}</p>
      </div>
      <AmountField name="opening" label="Cash in the drawer at the start" />
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      <button type="submit" disabled={isSaving} className={primaryClass}>
        Save starting cash
      </button>
    </form>
  );
}
