import { formatMoney } from "@/lib/receipts/receipt";
import type { DayReport, DrawerLine } from "@/lib/reports/day-report";
import {
  MethodsPanel,
  orders,
  Panel,
  Sum,
  Tiles,
  TotalPanel,
  WaitingNotice,
} from "@/components/reports/parts";
import { Difference, formatTime } from "./format";

/** An X or Z Report on screen: one drawer, or the whole restaurant. */
export function DayReportView({
  report,
  currency,
  showsDrawers,
}: {
  report: DayReport;
  currency: string;
  /** Lists every drawer. Left out when the report is about one. */
  showsDrawers: boolean;
}) {
  const money = (minor: number) => formatMoney(minor, currency);
  const { drawers, countedDrawers } = report;
  const hasUnknownStart = drawers.some((d) => d.openingMinor === null);
  return (
    <div className="space-y-4">
      <Tiles
        tiles={[
          ["Sales", money(report.salesMinor)],
          ["Paid orders", String(report.orderCount)],
          countedDrawers > 0
            ? [
                "Cash count",
                <Difference
                  key="difference"
                  minor={report.differenceMinor}
                  money={money}
                />,
              ]
            : ["Cash sales", money(report.cashSalesMinor)],
        ]}
      />
      <WaitingNotice
        count={report.waitingCount}
        amount={money(report.waitingMinor)}
      />
      {report.otherCount > 0 && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          The sales include {orders(report.otherCount)} worth{" "}
          {money(report.otherMinor)} that belong to none of these drawers, such
          as sales that arrived after the last Z Report.
          {report.otherCashMinor > 0 &&
            ` ${money(report.otherCashMinor)} of it is cash that no count below includes.`}
        </p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <Panel title={showsDrawers ? "Cash in all drawers" : "Cash"}>
          <dl className="space-y-2 text-xs">
            <Sum
              label="Cash at the start"
              value={
                hasUnknownStart && !showsDrawers
                  ? "Not entered yet"
                  : money(report.openingMinor)
              }
            />
            <Sum label="Cash sales" value={money(report.cashSalesMinor)} />
            <div className="flex justify-between gap-4 pt-2 border-t border-line font-bold text-sm">
              <dt>Should be there</dt>
              <dd className="font-mono">{money(report.expectedMinor)}</dd>
            </div>
            {countedDrawers > 0 && (
              <>
                <Sum
                  label={
                    countedDrawers < drawers.length
                      ? `Counted in ${countedDrawers} of ${drawers.length} drawers`
                      : "Counted"
                  }
                  value={money(report.countedMinor)}
                />
                <Sum
                  label="Difference"
                  value={
                    <Difference minor={report.differenceMinor} money={money} />
                  }
                />
              </>
            )}
          </dl>
          {hasUnknownStart && showsDrawers && (
            <p className="text-[11px] text-amber-300">
              A drawer has no starting cash yet. It counts as 0 here.
            </p>
          )}
        </Panel>
        <MethodsPanel methods={report.methods} money={money} />
        <TotalPanel report={report} money={money} />
        {showsDrawers && (
          <Panel title="Drawers">
            <ul className="divide-y divide-line">
              {drawers.map((drawer) => (
                <DrawerRow key={drawer.id} drawer={drawer} money={money} />
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}

function DrawerRow({
  drawer,
  money,
}: {
  drawer: DrawerLine;
  money: (minor: number) => string;
}) {
  return (
    <li
      aria-label={`Drawer of ${drawer.cashierName}`}
      className="py-3 first:pt-0 last:pb-0 text-xs space-y-1.5"
    >
      <div className="flex justify-between gap-4 font-bold">
        <span>{drawer.cashierName}</span>
        <Difference minor={drawer.differenceMinor} money={money} />
      </div>
      <p className="text-[11px] text-zinc-400">
        {drawer.deviceName}, {formatTime(drawer.openedAt)}
        {drawer.closedAt ? ` to ${formatTime(drawer.closedAt)}` : ", still open"}
      </p>
      <dl className="space-y-1">
        <Sum
          label={`Sales, ${orders(drawer.orderCount)}`}
          value={money(drawer.salesMinor)}
        />
        <Sum
          label="Cash that should be there"
          value={money(drawer.expectedMinor)}
        />
        {drawer.countedMinor !== null && (
          <Sum
            label={`Counted by ${drawer.countedByName ?? "?"}`}
            value={money(drawer.countedMinor)}
          />
        )}
      </dl>
      {drawer.note && <p className="text-zinc-300">Note: {drawer.note}</p>}
      {drawer.missingMinor > 0 && (
        <p className="text-amber-300">
          {money(drawer.missingMinor)} of cash sales have not arrived from{" "}
          {drawer.deviceName} yet, so the difference is not right. Connect that
          terminal to the internet.
        </p>
      )}
    </li>
  );
}
