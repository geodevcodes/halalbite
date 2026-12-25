"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Clock } from "lucide-react";
import { db } from "@/lib/db/pos-db";
import type { SavedOrder } from "@/lib/orders/hooks";
import { markPaymentFailed, markPaymentReceived } from "@/lib/orders/store";
import { fromMinor } from "@/lib/orders/totals";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { describeSaveError } from "./saveError";

/** An order whose card or transfer payment nothing has confirmed yet. */
export function PendingPayment({
  saved: { order, payments },
}: {
  saved: SavedOrder;
}) {
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const payment = payments.find((p) => p.status === "PENDING");
  if (!payment) return null;

  const settle = async (record: typeof markPaymentFailed) => {
    setError(null);
    try {
      await record(db, payment.localId);
    } catch (cause) {
      setError(describeSaveError(cause));
    }
  };

  return (
    <div className="h-dvh w-full bg-page text-ink flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-sm rounded-xl bg-raised border border-zinc-800 p-6 space-y-4 text-center">
        <div className="w-12 h-12 rounded-full bg-amber-500/20 text-amber-300 mx-auto flex items-center justify-center">
          <Clock size={26} />
        </div>
        <div className="space-y-1">
          <h1 className="text-base font-bold">
            Order #{order.number} is waiting for payment
          </h1>
          <p className="text-xs text-zinc-400">
            {PAYMENT_METHOD_LABELS[payment.method]} payment of ₦
            {fromMinor(payment.amountMinor).toFixed(2)} is not confirmed. Once
            the card machine approves it, or the transfer is in the restaurant&apos;s
            account, confirm it here.
          </p>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        )}
        {isAsking ? (
          <div className="space-y-2">
            <p className="text-xs text-amber-300">
              Only continue if you are sure the customer was not charged.
              Otherwise they could pay twice.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsAsking(false)}
                className="flex-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium cursor-pointer"
              >
                Go back
              </button>
              <button
                type="button"
                onClick={() => void settle(markPaymentFailed)}
                className="flex-1 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-bold cursor-pointer"
              >
                Customer was not charged
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
          <button
            type="button"
            onClick={() => void settle(markPaymentReceived)}
            className="w-full py-3 rounded-lg bg-[#0daa2b] hover:bg-[#0c9827] text-black text-sm font-bold cursor-pointer"
          >
            Confirm Payment
          </button>
          <div className="flex gap-2">
            <Link
              href="/order-summary"
              className="flex-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium"
            >
              Keep waiting
            </Link>
            <button
              type="button"
              onClick={() => setIsAsking(true)}
              className="flex-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium cursor-pointer"
            >
              Payment did not go through
            </button>
          </div>
          </div>
        )}
      </div>
    </div>
  );
}
