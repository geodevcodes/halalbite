import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { formatMoney } from "@/lib/receipts/receipt";
import { describeRange } from "@/lib/reports/period";
import type { ReportRange, SalesReport } from "@/lib/reports/sales-report";

/** The sales report for the receipt printer: black on white, 80 mm wide. */
export function SalesReportPaper({
  report,
  range,
  currency,
  restaurantName,
  source,
  printedAt,
}: {
  report: SalesReport;
  range: ReportRange;
  currency: string;
  restaurantName: string;
  /** Whose sales these are. */
  source: string;
  printedAt: number;
}) {
  const money = (minor: number) => formatMoney(minor, currency);
  const { salesMinor, subtotalMinor, discountMinor, taxMinor } = report;
  const taxAdded = salesMinor - subtotalMinor + discountMinor;
  const taxIncluded = taxMinor - taxAdded;

  const totals: [string, string][] = [
    ["Paid orders", String(report.orderCount)],
    ["Menu prices", money(subtotalMinor)],
  ];
  if (discountMinor > 0) totals.push(["Discounts", `-${money(discountMinor)}`]);
  if (taxAdded > 0) totals.push(["Tax added", money(taxAdded)]);
  if (taxIncluded > 0) totals.push(["Tax included", money(taxIncluded)]);

  const sections: [string, [string, string][]][] = [
    [
      "Payment methods",
      report.methods.map((m) => [
        `${PAYMENT_METHOD_LABELS[m.method]} (${m.orderCount})`,
        money(m.amountMinor),
      ]),
    ],
    [
      "Order types",
      report.salesByType.map((t) => [
        `${t.type} (${t.orderCount})`,
        money(t.amountMinor),
      ]),
    ],
    [
      "Cashiers",
      report.cashiers.map((c) => [
        `${c.name} (${c.orderCount})`,
        money(c.amountMinor),
      ]),
    ],
    [
      "Items sold, at menu prices",
      report.items.map((i) => [`${i.quantity} x ${i.name}`, money(i.amountMinor)]),
    ],
  ];

  return (
    <div
      className="receipt-paper paper w-full max-w-[320px] bg-white text-black p-5 text-[11px]"
      style={{ fontFamily: "'Courier New', Courier, monospace" }}
    >
      <div className="text-center pb-3 border-b border-dashed border-neutral-400 space-y-0.5">
        <div className="text-base font-black uppercase">{restaurantName}</div>
        <div className="font-bold uppercase pt-1">Sales report</div>
        <div>{describeRange(range)}</div>
        <div>{source}</div>
      </div>
      <Section lines={totals}>
        <div className="flex justify-between text-sm font-black pt-1">
          <span>SALES</span>
          <span>{money(salesMinor)}</span>
        </div>
      </Section>
      {report.waitingCount > 0 && (
        <Section
          lines={[
            [
              `Not paid or not confirmed (${report.waitingCount})`,
              money(report.waitingMinor),
            ],
          ]}
        >
          <div>Not included in the sales.</div>
        </Section>
      )}
      {sections.map(
        ([title, lines]) =>
          lines.length > 0 && (
            <Section key={title} title={title} lines={lines} />
          ),
      )}
      <div className="pt-3 text-center">
        Printed {new Date(printedAt).toLocaleString()}
      </div>
    </div>
  );
}

function Section({
  title,
  lines,
  children,
}: {
  title?: string;
  lines: [string, string][];
  children?: React.ReactNode;
}) {
  return (
    <div className="py-2.5 border-b border-dashed border-neutral-400 space-y-1">
      {title && <div className="font-bold uppercase">{title}</div>}
      {lines.map(([label, value], index) => (
        <div key={index} className="flex justify-between gap-2">
          <span>{label}</span>
          <span className="text-right whitespace-nowrap">{value}</span>
        </div>
      ))}
      {children}
    </div>
  );
}
