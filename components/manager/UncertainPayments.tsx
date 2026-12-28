"use client";

import React, { useState } from "react";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import type { UncertainPayment } from "@/lib/manager/api";
import { formatMoney } from "@/lib/receipts/receipt";
import {
  buttonClass,
  Card,
  fieldClass,
  primaryClass,
  Section,
  type SectionProps,
  useServerData,
} from "./shared";

/** Card and transfer payments the cashier saved as not received yet. */
export function UncertainPayments({ api, onExpired }: SectionProps) {
  const { data, error, isBusy, change } = useServerData(
    api.uncertainPayments,
    onExpired,
  );
  return (
    <Section
      title="Payments not confirmed"
      hint="Cashiers confirm card and transfer payments themselves. These are the ones they saved as not received yet. Look for each payment on the card terminal's slip or in the bank account. Nothing is charged here."
      error={error}
      isLoading={!data}
      emptyText={data?.length === 0 && "Every payment is settled."}
    >
      <ul className="space-y-2">
        {data?.map((payment) => (
          <Payment
            key={payment.id}
            payment={payment}
            isBusy={isBusy}
            onConfirm={(reference) =>
              change(() => api.confirmPayment(payment.id, reference))
            }
            onFail={() => change(() => api.failPayment(payment.id))}
          />
        ))}
      </ul>
    </Section>
  );
}

function Payment({
  payment,
  isBusy,
  onConfirm,
  onFail,
}: {
  payment: UncertainPayment;
  isBusy: boolean;
  onConfirm: (reference: string) => void;
  onFail: () => void;
}) {
  const [step, setStep] = useState<"choose" | "confirm" | "fail">("choose");
  const [reference, setReference] = useState<string>("");
  return (
    <Card>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-base">
        <span className="font-bold">Order #{payment.orderNumber}</span>
        <span className="font-bold">
          {formatMoney(payment.amountMinor, "NGN")}
        </span>
      </div>
      <p className="text-zinc-400">
        {PAYMENT_METHOD_LABELS[payment.method]},{" "}
        {new Date(payment.paidAt).toLocaleString()}, {payment.cashierName} on{" "}
        {payment.deviceName}
      </p>
      {step === "choose" && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStep("confirm")}
            className={buttonClass}
          >
            Money was received
          </button>
          <button
            type="button"
            onClick={() => setStep("fail")}
            className={buttonClass}
          >
            Customer was not charged
          </button>
        </div>
      )}
      {step === "confirm" && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm(reference.trim());
          }}
        >
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            required
            minLength={4}
            maxLength={80}
            placeholder="Transaction number on the slip or statement"
            aria-label="Transaction number"
            className={`${fieldClass} flex-1 min-w-52`}
          />
          <button type="submit" disabled={isBusy} className={primaryClass}>
            Confirm payment
          </button>
          <button
            type="button"
            onClick={() => setStep("choose")}
            className={buttonClass}
          >
            Go back
          </button>
        </form>
      )}
      {step === "fail" && (
        <div className="space-y-2">
          <p className="text-amber-300">
            The order becomes unpaid and can be paid again. Only continue if you
            are sure, or the customer could pay twice.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onFail}
              className={buttonClass}
            >
              Yes, not charged
            </button>
            <button
              type="button"
              onClick={() => setStep("choose")}
              className={buttonClass}
            >
              Go back
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
