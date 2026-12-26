"use client";

import React, { useState } from "react";
import { syncCatalog } from "@/lib/catalog/sync";
import type { ManagerSettings } from "@/lib/manager/api";
import {
  fieldClass,
  primaryClass,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

const POLICIES: Record<ManagerSettings["negativeStockPolicy"], string> = {
  WARN: "Warn, but allow the sale",
  BLOCK: "Refuse the sale",
  ALLOW: "Allow without a warning",
};

/** The restaurant's name, what receipts say, and what happens when stock runs out. */
export function Settings({ api, onExpired }: SectionProps) {
  const {
    data: settings,
    error,
    isBusy,
    change,
    reload,
  } = useServerData(api.settings, onExpired);
  const [isSaved, setIsSaved] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (name: string) => String(values.get(name)).trim();
    setIsSaved(false);
    const isDone = await change(async () => {
      await api.saveSettings({
        restaurantName: text("restaurantName"),
        receiptAddress: text("receiptAddress"),
        receiptPhone: text("receiptPhone"),
        receiptFooter: text("receiptFooter"),
        negativeStockPolicy: text(
          "negativeStockPolicy",
        ) as ManagerSettings["negativeStockPolicy"],
      });
      // A terminal has it itself before this says so. Elsewhere it does nothing.
      await syncCatalog();
    });
    setIsSaved(isDone);
  };

  const label = "block space-y-1 text-[11px] text-zinc-400";
  return (
    <Section
      title="Settings"
      hint="These apply to every terminal of the restaurant."
      error={error}
      isLoading={!settings}
      onRetry={settings ? undefined : reload}
    >
      {settings && (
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
              defaultValue={settings.restaurantName}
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
          {isSaved && (
            <p role="status" className="text-xs text-zinc-300">
              Saved. Every terminal receives it within a minute.
            </p>
          )}
        </form>
      )}
    </Section>
  );
}
