"use client";

import React from "react";
import {
  buttonClass,
  Card,
  Section,
  type SectionProps,
  useServerData,
} from "./shared";

const RESOLUTIONS = {
  PAID: "One order was paid",
  MOVED: "One order was moved",
  SHARED: "The guests share the table",
};

/** Tables that two terminals gave to different guests. */
export function TableConflicts({ api, onExpired }: SectionProps) {
  const { data, error, isBusy, change } = useServerData(
    api.tableConflicts,
    onExpired,
  );
  // Most restaurants never have one, so it only shows up when it happens.
  if (!error && !data?.length) return null;
  const hasOpen = data?.some((conflict) => conflict.status === "OPEN");
  return (
    <Section
      title="Double-booked tables"
      hint="Move one of the orders under Rooms, on the terminal that took it, or say that the guests share the table."
      error={error}
      isLoading={!data}
      emptyText={!hasOpen && "No table is double-booked."}
    >
      <ul className="space-y-2">
        {data?.map((conflict) => (
          <Card key={conflict.id}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="space-y-1">
                <span className="font-bold">Table {conflict.tableName}</span>
                <p className="text-zinc-400">
                  Orders #{conflict.orderNumbers.join(" and #")},{" "}
                  {new Date(conflict.createdAt).toLocaleString()}
                </p>
              </div>
              {conflict.status === "OPEN" ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => change(() => api.shareTable(conflict.id))}
                  className={buttonClass}
                >
                  They share the table
                </button>
              ) : (
                <span className="text-zinc-400">
                  {conflict.resolution && RESOLUTIONS[conflict.resolution]}
                </span>
              )}
            </div>
          </Card>
        ))}
      </ul>
    </Section>
  );
}
