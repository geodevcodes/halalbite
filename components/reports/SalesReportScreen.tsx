"use client";

import { useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/pos-db";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { printPaper } from "@/lib/receipts/print";
import { formatMoney } from "@/lib/receipts/receipt";
import { useLocalReport, useRestaurantReport } from "@/lib/reports/hooks";
import { describeRange, type Period } from "@/lib/reports/period";
import type { ReportRange, SalesReport } from "@/lib/reports/sales-report";
import { ReportPage, useReportScope } from "./ReportPage";
import { SalesReportPaper } from "./SalesReportPaper";

export function SalesReportScreen() {
  const scope = useReportScope();
  const [period, setPeriod] = useState<Period>(1);
  const terminal = useLiveQuery(() => db.terminal.get("current"));
  const local = useLocalReport(period);
  const restaurant = useRestaurantReport(scope.api, period, scope.handleError);

  const isRestaurant = scope.scope === "restaurant";
  const shown = isRestaurant ? restaurant.result : local;
  const report = shown?.report;
  const range = shown?.range;
  const currency = local?.currency ?? "NGN";

  const print = () => {
    if (!report || !range || !terminal) return;
    printPaper(
      <SalesReportPaper
        report={report}
        range={range}
        currency={currency}
        restaurantName={terminal.restaurantName}
        source={isRestaurant ? "All terminals" : terminal.deviceName}
        printedAt={Date.now()}
      />,
    );
  };

  return (
    <ReportPage
      title="Sales Report"
      purpose="sales"
      period={period}
      onPeriodChange={setPeriod}
      scope={scope}
      isConnected={local?.report !== null}
      loadedAt={restaurant.result?.loadedAt}
      onRefresh={restaurant.reload}
      onPrint={{
        label: "Print",
        action: report && terminal ? print : null,
      }}
    >
      {report && range ? (
        <Report
          report={report}
          range={range}
          currency={currency}
          showsTerminals={isRestaurant}
        />
      ) : (
        !scope.error && (
          <p className="py-16 text-center text-xs text-zinc-400">
            Loading sales...
          </p>
        )
      )}
    </ReportPage>
  );
}

function Report({
  report,
  range,
  currency,
  showsTerminals,
}: {
  report: SalesReport;
  range: ReportRange;
  currency: string;
  showsTerminals: boolean;
}) {
  const money = (minor: number) => formatMoney(minor, currency);
  const { salesMinor, orderCount } = report;
  const taxAdded = salesMinor - report.subtotalMinor + report.discountMinor;
  const taxIncluded = report.taxMinor - taxAdded;
  const isOneDay = range.days === 1;
  const orders = (count: number) =>
    `${count} ${count === 1 ? "order" : "orders"}`;
  const withOrders = (
    rows: { name: string; amountMinor: number; orderCount: number }[],
  ) =>
    rows.map(({ name, amountMinor, orderCount }) => ({
      name,
      detail: orders(orderCount),
      amountMinor,
    }));

  return (
    <div className="space-y-4">
      <h2 className="text-sm font-bold">{describeRange(range)}</h2>
      <dl className="grid grid-cols-3 gap-3">
        {[
          ["Sales", money(salesMinor)],
          ["Paid orders", String(orderCount)],
          [
            "Average order",
            money(orderCount ? Math.round(salesMinor / orderCount) : 0),
          ],
        ].map(([label, value]) => (
          <div
            key={label}
            className="p-4 rounded-xl bg-card border border-line-strong shadow-sm min-w-0"
          >
            <dt className="text-xs text-zinc-400">{label}</dt>
            <dd className="mt-1 text-sm sm:text-xl font-bold font-mono break-words">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {report.waitingCount > 0 && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          Not included: {orders(report.waitingCount)} worth{" "}
          {money(report.waitingMinor)} not paid, or paid by card or transfer
          without confirmation.{" "}
          <Link href="/transactions" className="font-bold underline">
            Open Transactions
          </Link>
        </p>
      )}

      {orderCount === 0 ? (
        <p className="py-16 text-center text-xs text-zinc-400">
          No sales in this time.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <Panel title="How the total adds up">
            <dl className="space-y-2 text-xs">
              <Sum label="Menu prices" value={money(report.subtotalMinor)} />
              <Sum
                label="Discounts"
                value={`${report.discountMinor > 0 ? "-" : ""}${money(report.discountMinor)}`}
              />
              {taxAdded > 0 && (
                <Sum label="Tax added" value={money(taxAdded)} />
              )}
              <div className="flex justify-between gap-4 pt-2 border-t border-line font-bold text-sm">
                <dt>Sales</dt>
                <dd className="font-mono">{money(salesMinor)}</dd>
              </div>
              {taxIncluded > 0 && (
                <Sum label="Tax included in that" value={money(taxIncluded)} />
              )}
            </dl>
          </Panel>
          <Breakdown
            title="Payment methods"
            money={money}
            rows={report.methods.map(({ method, ...rest }) => ({
              name: PAYMENT_METHOD_LABELS[method],
              detail: orders(rest.orderCount),
              amountMinor: rest.amountMinor,
            }))}
          />
          <Breakdown
            title="Order types"
            money={money}
            rows={withOrders(
              report.salesByType.map(({ type, ...rest }) => ({
                name: type,
                ...rest,
              })),
            )}
          />
          <Breakdown
            title="Cashiers"
            money={money}
            rows={withOrders(report.cashiers)}
          />
          {showsTerminals && (
            <Breakdown
              title="Terminals"
              money={money}
              rows={withOrders(report.terminals)}
            />
          )}
          <Breakdown
            title={isOneDay ? "Hours" : "Days"}
            money={money}
            rows={withOrders(
              report.points
                .filter((point) => point.orderCount > 0)
                .map(({ at, ...rest }) => ({
                  name: isOneDay
                    ? new Date(at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : new Date(at).toLocaleDateString("en-GB", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      }),
                  ...rest,
                })),
            )}
          />
          <Breakdown
            title="Categories"
            hint="Menu prices, before discounts and tax"
            money={money}
            rows={report.categories}
          />
          <Breakdown
            title="Items sold"
            hint="Menu prices, before discounts and tax"
            money={money}
            rows={report.items.map(({ name, quantity, amountMinor }) => ({
              name,
              detail: `${quantity} sold`,
              amountMinor,
            }))}
          />
        </div>
      )}
    </div>
  );
}

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-zinc-400">{label}</dt>
      <dd className="font-mono">{value}</dd>
    </div>
  );
}

function Panel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="p-5 rounded-xl bg-card border border-line-strong shadow-sm space-y-3"
    >
      <div>
        <h3 className="text-sm font-bold">{title}</h3>
        {hint && <p className="text-[11px] text-zinc-400">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Breakdown({
  title,
  hint,
  rows,
  money,
}: {
  title: string;
  hint?: string;
  rows: { name: string; detail?: string; amountMinor: number }[];
  money: (minor: number) => string;
}) {
  const total = rows.reduce((sum, row) => sum + row.amountMinor, 0);
  return (
    <Panel title={title} hint={hint}>
      <table className="w-full text-xs">
        <tbody className="divide-y divide-line">
          {rows.map((row, index) => (
            <tr key={index}>
              <th scope="row" className="w-full py-2 pr-2 text-left font-medium">
                {row.name}
              </th>
              <td className="py-2 px-2 text-right text-zinc-400 whitespace-nowrap">
                {row.detail}
              </td>
              <td className="py-2 px-2 text-right text-zinc-400">
                {total > 0 ? Math.round((row.amountMinor / total) * 100) : 0}%
              </td>
              <td className="py-2 pl-2 text-right font-mono font-bold whitespace-nowrap">
                {money(row.amountMinor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
