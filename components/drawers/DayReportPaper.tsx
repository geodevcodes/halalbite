import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { formatMoney } from "@/lib/receipts/receipt";
import type { DayReport } from "@/lib/reports/day-report";
import { splitTax } from "@/components/reports/parts";
import { Section } from "@/components/reports/SalesReportPaper";
import { describeDifference, formatTime } from "./format";

export interface DayReportPaperProps {
  /** Such as "X Report" or "Z Report 12". */
  title: string;
  report: DayReport;
  currency: string;
  restaurantName: string;
  /** Whose sales these are. */
  source: string;
  printedAt: number;
}

/** An X or Z Report for the receipt printer: black on white, 80 mm wide. */
export function DayReportPaper({
  title,
  report,
  currency,
  restaurantName,
  source,
  printedAt,
}: DayReportPaperProps) {
  const money = (minor: number) => formatMoney(minor, currency);
  const tax = splitTax(report);
  const isOneDrawer = report.drawers.length === 1;

  const totals: [string, string][] = [
    ["Paid orders", String(report.orderCount)],
    ["Menu prices", money(report.subtotalMinor)],
  ];
  if (report.discountMinor > 0) {
    totals.push(["Discounts", `-${money(report.discountMinor)}`]);
  }
  if (tax.added > 0) totals.push(["Tax added", money(tax.added)]);
  if (tax.included > 0) totals.push(["Tax included", money(tax.included)]);

  const cash: [string, string][] = [
    [
      "At the start",
      isOneDrawer && report.drawers[0].openingMinor === null
        ? "not entered"
        : money(report.openingMinor),
    ],
    ["Cash sales", money(report.cashSalesMinor)],
    ["Should be there", money(report.expectedMinor)],
  ];
  if (report.countedDrawers > 0) {
    cash.push(
      [
        report.countedDrawers < report.drawers.length
          ? `Counted (${report.countedDrawers} of ${report.drawers.length})`
          : "Counted",
        money(report.countedMinor),
      ],
      ["Difference", describeDifference(report.differenceMinor, money)],
    );
  }

  return (
    <div
      className="receipt-paper paper w-full max-w-[320px] bg-white text-black p-5 text-[11px]"
      style={{ fontFamily: "'Courier New', Courier, monospace" }}
    >
      <div className="text-center pb-3 border-b border-dashed border-neutral-400 space-y-0.5">
        <div className="text-base font-black uppercase">{restaurantName}</div>
        <div className="font-bold uppercase pt-1">{title}</div>
        <div>
          {formatTime(report.from)} - {formatTime(report.to)}
        </div>
        <div>{source}</div>
      </div>
      <Section lines={totals}>
        <div className="flex justify-between text-sm font-black pt-1">
          <span>SALES</span>
          <span>{money(report.salesMinor)}</span>
        </div>
      </Section>
      {report.waitingCount > 0 && (
        <Section
          lines={[
            [`Not confirmed (${report.waitingCount})`, money(report.waitingMinor)],
          ]}
        >
          <div>Not included in the sales.</div>
        </Section>
      )}
      {report.methods.length > 0 && (
        <Section
          title="Payment methods"
          lines={report.methods.map((m) => [
            `${PAYMENT_METHOD_LABELS[m.method]} (${m.orderCount})`,
            money(m.amountMinor),
          ])}
        />
      )}
      <Section title="Cash" lines={cash} />
      {report.otherCount > 0 && (
        <Section
          lines={[
            [`In no drawer here (${report.otherCount})`, money(report.otherMinor)],
            ["Of which cash", money(report.otherCashMinor)],
          ]}
        >
          <div>Included in the sales.</div>
        </Section>
      )}
      {report.drawers.map((drawer) => {
        const lines: [string, string][] = isOneDrawer
          ? []
          : [
              [`Sales (${drawer.orderCount})`, money(drawer.salesMinor)],
              ["Should be there", money(drawer.expectedMinor)],
            ];
        if (!isOneDrawer && drawer.countedMinor !== null) {
          lines.push(["Counted", money(drawer.countedMinor)]);
        }
        if (!isOneDrawer) {
          lines.push([
            "Difference",
            drawer.differenceMinor === null
              ? "not counted"
              : describeDifference(drawer.differenceMinor, money),
          ]);
        }
        return (
          <Section
            key={drawer.id}
            title={`${drawer.cashierName}, ${drawer.deviceName}`}
            lines={lines}
          >
            {drawer.countedByName && <div>Counted by {drawer.countedByName}</div>}
            {drawer.note && <div>Note: {drawer.note}</div>}
            {drawer.missingMinor > 0 && (
              <div>{money(drawer.missingMinor)} of sales had not arrived</div>
            )}
          </Section>
        );
      })}
      <div className="pt-8">Signature ____________________</div>
      <div className="pt-3 text-center">
        Printed {new Date(printedAt).toLocaleString()}
      </div>
    </div>
  );
}
