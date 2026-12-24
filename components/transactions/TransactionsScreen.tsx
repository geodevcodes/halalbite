"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { buttonClass, fieldClass } from "@/components/manager/shared";
import { Pills } from "@/components/reports/PeriodPicker";
import { ReportPage, useReportScope } from "@/components/reports/ReportPage";
import type { PaymentMethod } from "@/lib/db/pos-db";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { formatMoney } from "@/lib/receipts/receipt";
import type { Period } from "@/lib/reports/period";
import {
  useLocalTransactions,
  useRestaurantTransactions,
} from "@/lib/transactions/hooks";
import type {
  PaymentOutcome,
  Transaction,
  TransactionTotals,
} from "@/lib/transactions/transactions";
import { OUTCOMES, OutcomeBadge } from "./OutcomeBadge";
import { TransactionDetails } from "./TransactionDetails";

export function TransactionsScreen() {
  const scope = useReportScope();
  const [period, setPeriod] = useState<Period>(1);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [outcome, setOutcome] = useState<PaymentOutcome | null>(null);
  const [search, setSearch] = useState<string>("");
  const [openId, setOpenId] = useState<string | null>(null);

  const filter = { method, outcome, search };
  const local = useLocalTransactions(period, filter);
  const restaurant = useRestaurantTransactions(
    scope.api,
    period,
    filter,
    scope.handleError,
  );
  const isRestaurant = scope.scope === "restaurant";
  const list = isRestaurant ? restaurant.result : local.list;
  const hasMore = isRestaurant
    ? !!restaurant.result?.nextCursor
    : !!local.list?.hasMore;
  const isFiltered = !!(method || outcome || search.trim());
  const opened = list?.payments.find(({ id }) => id === openId);

  return (
    <ReportPage
      title="Transactions"
      purpose="transactions"
      period={period}
      onPeriodChange={setPeriod}
      scope={scope}
      isConnected={local.list !== null}
      loadedAt={restaurant.result?.loadedAt}
      onRefresh={restaurant.reload}
    >
      {list?.totals && <Totals totals={list.totals} />}

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative flex-1 min-w-[220px]">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
          />
          <input
            type="search"
            value={search}
            maxLength={80}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Order number, customer, cashier or reference"
            aria-label="Search transactions"
            className={`${fieldClass} w-full pl-9`}
          />
        </label>
        <select
          aria-label="Payment method"
          value={method ?? ""}
          onChange={(event) =>
            setMethod((event.target.value || null) as PaymentMethod | null)
          }
          className={`${fieldClass} cursor-pointer`}
        >
          <option value="">All methods</option>
          {Object.entries(PAYMENT_METHOD_LABELS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
        <Pills<PaymentOutcome | "ALL">
          label="Payment status"
          value={outcome ?? "ALL"}
          options={[
            ["ALL", "All"],
            ["PAID", OUTCOMES.PAID.label],
            ["WAITING", OUTCOMES.WAITING.label],
            ["FAILED", OUTCOMES.FAILED.label],
          ]}
          onChange={(next) => setOutcome(next === "ALL" ? null : next)}
        />
      </div>

      {list ? (
        <>
          {list.payments.length === 0 ? (
            <p className="py-16 text-center text-xs text-zinc-400">
              {isFiltered
                ? "No transaction matches your search."
                : "No transactions in this time."}
            </p>
          ) : (
            <TransactionTable
              transactions={list.payments}
              showsTerminal={isRestaurant}
              onOpen={setOpenId}
            />
          )}
          {hasMore && (
            <div className="text-center">
              <button
                type="button"
                disabled={restaurant.isLoadingMore}
                onClick={isRestaurant ? restaurant.showMore : local.showMore}
                className={buttonClass}
              >
                {restaurant.isLoadingMore ? "Loading..." : "Show more"}
              </button>
            </div>
          )}
        </>
      ) : (
        !scope.error && (
          <p className="py-16 text-center text-xs text-zinc-400">
            Loading transactions...
          </p>
        )
      )}

      {opened && (
        <TransactionDetails
          key={opened.id}
          transaction={opened}
          onClose={() => setOpenId(null)}
        />
      )}
    </ReportPage>
  );
}

function Totals({ totals }: { totals: TransactionTotals }) {
  return (
    <dl className="grid grid-cols-3 gap-3">
      {(["PAID", "WAITING", "FAILED"] as const).map((outcome) => (
        <div
          key={outcome}
          className="p-4 rounded-xl bg-card border border-line-strong shadow-sm min-w-0"
        >
          <dt className="text-xs text-zinc-400">
            {OUTCOMES[outcome].label} ({totals[outcome].count})
          </dt>
          <dd
            className={`mt-1 text-sm sm:text-lg font-bold font-mono break-words ${
              outcome === "PAID" ? "text-ink" : "text-zinc-300"
            }`}
          >
            {formatMoney(totals[outcome].amountMinor, "NGN")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TransactionTable({
  transactions,
  showsTerminal,
  onOpen,
}: {
  transactions: Transaction[];
  showsTerminal: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="rounded-xl bg-card border border-line-strong shadow-sm overflow-hidden">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-line-strong text-zinc-400 text-[11px]">
            <th className="px-4 py-3 font-medium">Order</th>
            <th className="px-2 py-3 font-medium">Customer</th>
            <th className="px-2 py-3 font-medium hidden md:table-cell">
              {showsTerminal ? "Cashier and terminal" : "Cashier"}
            </th>
            <th className="px-2 py-3 font-medium">Method</th>
            <th className="px-2 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {transactions.map((transaction) => {
            const { id, order, method, outcome } = transaction;
            return (
              <tr
                key={id}
                onClick={() => onOpen(id)}
                className="hover:bg-zinc-800/30 transition-colors cursor-pointer"
              >
                <td className="px-4 py-3">
                  <button
                    type="button"
                    aria-label={`Open order ${order.number}`}
                    className="font-bold font-mono text-ink cursor-pointer"
                  >
                    #{order.number}
                  </button>
                  <div className="text-[11px] text-zinc-400 whitespace-nowrap">
                    {new Date(transaction.paidAt).toLocaleString([], {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </td>
                <td className="px-2 py-3 text-zinc-300">
                  {order.tableName
                    ? `Table ${order.tableName}`
                    : order.customerName || "Walk-in"}
                  <div className="text-[11px] text-zinc-400">{order.type}</div>
                </td>
                <td className="px-2 py-3 text-zinc-300 hidden md:table-cell">
                  {transaction.cashierName}
                  {showsTerminal && (
                    <div className="text-[11px] text-zinc-400">
                      {transaction.deviceName}
                    </div>
                  )}
                </td>
                <td className="px-2 py-3 text-zinc-300">
                  {PAYMENT_METHOD_LABELS[method]}
                </td>
                <td className="px-2 py-3">
                  <OutcomeBadge outcome={outcome} />
                  {transaction.isUnsent && (
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Not sent yet
                    </div>
                  )}
                </td>
                <td
                  className={`px-4 py-3 font-mono font-bold text-right whitespace-nowrap ${
                    outcome === "PAID" ? "text-ink" : "text-zinc-400"
                  } ${outcome === "FAILED" ? "line-through" : ""}`}
                >
                  {formatMoney(transaction.amountMinor, "NGN")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
