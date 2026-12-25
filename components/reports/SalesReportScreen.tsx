"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/pos-db";
import { printPaper } from "@/lib/receipts/print";
import { formatMoney } from "@/lib/receipts/receipt";
import { useLocalReport, useRestaurantReport } from "@/lib/reports/hooks";
import { describeRange, type Period } from "@/lib/reports/period";
import type { ReportRange, SalesReport } from "@/lib/reports/sales-report";
import {
  Breakdown,
  MethodsPanel,
  orders,
  Tiles,
  TotalPanel,
  WaitingNotice,
} from "./parts";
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
  const isOneDay = range.days === 1;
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
      <Tiles
        tiles={[
          ["Sales", money(salesMinor)],
          ["Paid orders", String(orderCount)],
          [
            "Average order",
            money(orderCount ? Math.round(salesMinor / orderCount) : 0),
          ],
        ]}
      />
      <WaitingNotice
        count={report.waitingCount}
        amount={money(report.waitingMinor)}
      />

      {orderCount === 0 ? (
        <p className="py-16 text-center text-xs text-zinc-400">
          No sales in this time.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <TotalPanel report={report} money={money} />
          <MethodsPanel methods={report.methods} money={money} />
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
