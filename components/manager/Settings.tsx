"use client";

import React, { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { syncCatalog } from "@/lib/catalog/sync";
import { ApiError } from "@/lib/catalog/api";
import { useTerminal } from "@/lib/catalog/hooks";
import { db, type LocalSettings } from "@/lib/db/pos-db";
import {
  describeError,
  fieldClass,
  primaryClass,
  Section,
  type SectionProps,
} from "./shared";

const POLICIES: Record<LocalSettings["negativeStockPolicy"], string> = {
  WARN: "Warn, but allow the sale",
  BLOCK: "Refuse the sale",
  ALLOW: "Allow without a warning",
};

/** The restaurant's name, what receipts say, and what happens when stock runs out. */
export function Settings({ api, onExpired }: SectionProps) {
  const settings = useLiveQuery(() => db.settings.get("current"));
  const registration = useTerminal()?.registration;
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (name: string) => String(values.get(name)).trim();
    setIsBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api.saveSettings({
        restaurantName: text("restaurantName"),
        receiptAddress: text("receiptAddress"),
        receiptPhone: text("receiptPhone"),
        receiptFooter: text("receiptFooter"),
        negativeStockPolicy: text(
          "negativeStockPolicy",
        ) as LocalSettings["negativeStockPolicy"],
      });
      await syncCatalog();
      setMessage("Saved. Other terminals receive it within a minute.");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) onExpired();
      else setError(describeError(cause));
    } finally {
      setIsBusy(false);
    }
  };

  const label = "block space-y-1 text-[11px] text-zinc-400";
  return (
    <Section
      title="Settings"
      hint="These apply to every terminal of the restaurant."
      error={error}
      isLoading={!settings || !registration}
    >
      {settings && registration && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg bg-raised border border-line-strong p-4 space-y-4"
        >
          <label className={label}>
            <span>Restaurant name (on terminals, receipts and reports)</span>
            <input
              name="restaurantName"
              required
              pattern=".*\S.*"
              title="Type a name"
              maxLength={60}
              defaultValue={registration.restaurantName}
              className={`${fieldClass} w-full`}
            />
          </label>
          <label className={label}>
            <span>Address on receipts</span>
            <textarea
              name="receiptAddress"
              rows={2}
              maxLength={200}
              defaultValue={settings.receiptAddress}
              className={`${fieldClass} w-full h-auto py-2`}
            />
          </label>
          <label className={label}>
            <span>Phone on receipts</span>
            <input
              name="receiptPhone"
              maxLength={40}
              defaultValue={settings.receiptPhone}
              className={`${fieldClass} w-full`}
            />
          </label>
          <label className={label}>
            <span>Text at the end of receipts</span>
            <textarea
              name="receiptFooter"
              rows={2}
              maxLength={300}
              defaultValue={settings.receiptFooter}
              className={`${fieldClass} w-full h-auto py-2`}
            />
          </label>
          <label className={label}>
            <span>When stock runs out</span>
            <select
              name="negativeStockPolicy"
              defaultValue={settings.negativeStockPolicy}
              className={`${fieldClass} w-full`}
            >
              {Object.entries(POLICIES).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={isBusy} className={primaryClass}>
            {isBusy ? "Saving..." : "Save settings"}
          </button>
          {message && (
            <p role="status" className="text-xs text-zinc-300">
              {message}
            </p>
          )}
        </form>
      )}
    </Section>
  );
}
