"use client";

import React, { useState } from "react";
import type { FlaggedSale } from "@/lib/manager/api";
import { operationLabel } from "@/lib/orders/labels";
import {
  buttonClass,
  Card,
  fieldClass,
  Section,
  type SectionProps,
  useServerData,
} from "./shared";

/** Sales the server stored but found something odd about. */
export function FlaggedSales({ api, onExpired }: SectionProps) {
  const { data, error, isBusy, change } = useServerData(
    api.flaggedSales,
    onExpired,
  );
  return (
    <Section
      title="Flagged sales"
      hint="These sales are stored. Look at the reason, put it right if needed, then mark the sale as checked."
      error={error}
      isLoading={!data}
      emptyText={data?.length === 0 && "Nothing to check."}
    >
      <ul className="space-y-2">
        {data?.map((sale) => (
          <Sale
            key={sale.id}
            sale={sale}
            isBusy={isBusy}
            onResolve={(note) => change(() => api.resolveSale(sale.id, note))}
          />
        ))}
      </ul>
    </Section>
  );
}

function Sale({
  sale,
  isBusy,
  onResolve,
}: {
  sale: FlaggedSale;
  isBusy: boolean;
  onResolve: (note: string) => void;
}) {
  const [note, setNote] = useState<string>("");
  return (
    <Card>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-base">
        <span className="font-bold">
          {operationLabel(sale.type, sale.orderNumber)}
        </span>
        <span className="text-sm text-zinc-400">
          {new Date(sale.createdAt).toLocaleString()}
        </span>
      </div>
      <ul className="space-y-1 text-amber-300">
        {sale.issues.map((issue, index) => (
          <li key={index}>{issue.message}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={300}
          placeholder="Note (optional)"
          aria-label={`Note for ${sale.orderNumber ? `order ${sale.orderNumber}` : "the cash drawer"}`}
          className={`${fieldClass} flex-1 min-w-52`}
        />
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onResolve(note.trim())}
          className={buttonClass}
        >
          Mark as checked
        </button>
      </div>
    </Card>
  );
}
