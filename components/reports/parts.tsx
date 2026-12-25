import type { ReactNode } from "react";
import Link from "next/link";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import type { SalesReport } from "@/lib/reports/sales-report";

type Money = (minor: number) => string;

export const orders = (count: number) =>
  `${count} ${count === 1 ? "order" : "orders"}`;

export function Tiles({ tiles }: { tiles: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-3 gap-3">
      {tiles.map(([label, value]) => (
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
  );
}

export function WaitingNotice({
  count,
  amount,
}: {
  count: number;
  amount: string;
}) {
  if (count === 0) return null;
  return (
    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
      Not included: {orders(count)} worth {amount} not paid, or paid by card or
      transfer without confirmation.{" "}
      <Link href="/transactions" className="font-bold underline">
        Open Transactions
      </Link>
    </p>
  );
}

/** Tax is added to the prices or part of them, depending on the settings. */
export function splitTax(report: Totals) {
  const added = report.salesMinor - report.subtotalMinor + report.discountMinor;
  return { added, included: report.taxMinor - added };
}

type Totals = Pick<
  SalesReport,
  "salesMinor" | "subtotalMinor" | "discountMinor" | "taxMinor"
>;

export function TotalPanel({ report, money }: { report: Totals; money: Money }) {
  const tax = splitTax(report);
  return (
    <Panel title="How the total adds up">
      <dl className="space-y-2 text-xs">
        <Sum label="Menu prices" value={money(report.subtotalMinor)} />
        <Sum
          label="Discounts"
          value={`${report.discountMinor > 0 ? "-" : ""}${money(report.discountMinor)}`}
        />
        {tax.added > 0 && <Sum label="Tax added" value={money(tax.added)} />}
        <div className="flex justify-between gap-4 pt-2 border-t border-line font-bold text-sm">
          <dt>Sales</dt>
          <dd className="font-mono">{money(report.salesMinor)}</dd>
        </div>
        {tax.included > 0 && (
          <Sum label="Tax included in that" value={money(tax.included)} />
        )}
      </dl>
    </Panel>
  );
}

export function MethodsPanel({
  methods,
  money,
}: {
  methods: SalesReport["methods"];
  money: Money;
}) {
  return (
    <Breakdown
      title="Payment methods"
      money={money}
      rows={methods.map(({ method, orderCount, amountMinor }) => ({
        name: PAYMENT_METHOD_LABELS[method],
        detail: orders(orderCount),
        amountMinor,
      }))}
    />
  );
}

export function Sum({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-zinc-400">{label}</dt>
      <dd className="font-mono">{value}</dd>
    </div>
  );
}

export function Panel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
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

export function Breakdown({
  title,
  hint,
  rows,
  money,
}: {
  title: string;
  hint?: string;
  rows: { name: string; detail?: string; amountMinor: number }[];
  money: Money;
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
