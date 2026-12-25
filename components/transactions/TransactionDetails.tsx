"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Printer, X } from "lucide-react";
import { buttonClass, primaryClass } from "@/components/manager/shared";
import { useSavedOrder } from "@/lib/orders/hooks";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { printOrder } from "@/lib/receipts/print";
import { formatMoney } from "@/lib/receipts/receipt";
import type { Transaction } from "@/lib/transactions/transactions";
import { OutcomeBadge } from "./OutcomeBadge";

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-zinc-400">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

export function TransactionDetails({
  transaction,
  onClose,
}: {
  transaction: Transaction;
  onClose: () => void;
}) {
  const { order, outcome, method, reference } = transaction;
  // Receipts are printed from the order stored on the terminal that made it.
  const isStoredHere = !!useSavedOrder(order.id);
  const money = (minor: number) => formatMoney(minor, "NGN");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-scrim backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Order ${order.number}`}
        className="bg-card border border-line-strong rounded-lg max-w-md w-full shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-line-strong flex items-center justify-between bg-bar">
          <div className="flex items-center gap-3">
            <h2 className="font-semibold text-sm">Order #{order.number}</h2>
            <OutcomeBadge outcome={outcome} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-neutral-400 hover:text-ink p-1 rounded hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 [&>*+*]:border-t [&>*+*]:border-line [&>*+*]:pt-4">
          <dl className="space-y-1.5">
            <Line
              label="Date"
              value={new Date(transaction.paidAt).toLocaleString()}
            />
            <Line label="Order type" value={order.type} />
            {order.tableName && <Line label="Table" value={order.tableName} />}
            <Line label="Customer" value={order.customerName || "Walk-in"} />
            <Line label="Cashier" value={transaction.cashierName} />
            <Line label="Terminal" value={transaction.deviceName} />
          </dl>

          <ul aria-label="Items" className="space-y-1.5">
            {order.items.map((item, index) => (
              <li key={index} className="flex justify-between gap-4">
                <span>
                  {item.quantity} × {item.name}
                </span>
                <span className="font-mono whitespace-nowrap">
                  {money(item.unitPriceMinor * item.quantity)}
                </span>
              </li>
            ))}
          </ul>

          <dl className="space-y-1.5">
            <Line label="Subtotal" value={money(order.subtotalMinor)} />
            {order.discountMinor > 0 && (
              <Line label="Discount" value={`-${money(order.discountMinor)}`} />
            )}
            <Line
              label={order.pricesIncludeTax ? "Tax included" : "Tax"}
              value={money(order.taxMinor)}
            />
            <div className="flex justify-between gap-4 text-sm font-bold">
              <dt>Total</dt>
              <dd>{money(order.totalMinor)}</dd>
            </div>
          </dl>

          <dl className="space-y-1.5">
            <Line label="Payment" value={PAYMENT_METHOD_LABELS[method]} />
            {method === "CASH" && outcome === "PAID" && (
              <>
                <Line label="Received" value={money(transaction.tenderedMinor)} />
                <Line label="Change" value={money(transaction.changeMinor)} />
              </>
            )}
            {method !== "CASH" && outcome === "PAID" && (
              <Line
                label="Confirmed by"
                value={reference ? "A manager" : transaction.cashierName}
              />
            )}
            {reference && <Line label="Reference" value={reference} />}
          </dl>

          {outcome === "WAITING" && (
            <p className="text-amber-300">
              Nothing has confirmed that this money arrived, so it does not
              count as a sale.{" "}
              {isStoredHere ? (
                <Link
                  href={`/quick-sales?order=${order.id}`}
                  className="font-bold underline"
                >
                  Open the order
                </Link>
              ) : (
                `Open the order on ${transaction.deviceName}`
              )}{" "}
              to confirm it, or let a manager settle it under{" "}
              <Link href="/manager?tab=payments" className="font-bold underline">
                Manager, Payments
              </Link>
              .
            </p>
          )}
          {outcome === "FAILED" && (
            <p className="text-zinc-400">
              This payment did not go through and does not count as a sale.
            </p>
          )}
        </div>

        <div className="px-5 py-3 border-t border-line-strong bg-subtle flex items-center justify-between gap-3">
          <p className="text-zinc-400">
            {!isStoredHere &&
              `The receipt can be printed on ${transaction.deviceName}.`}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={buttonClass}>
              Close
            </button>
            {isStoredHere && (
              <button
                type="button"
                onClick={() => void printOrder(order.id, "RECEIPT")}
                className={`${primaryClass} flex items-center gap-1.5`}
              >
                <Printer size={14} />
                {outcome === "PAID" ? "Print receipt" : "Print bill"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
