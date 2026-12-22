"use client";

import React, { useCallback, useState } from "react";
import type { FlaggedSale } from "@/lib/manager/api";
import {
  buttonClass,
  Card,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

const STATUS: Record<FlaggedSale["status"], [string, string]> = {
  SYNCED: ["Accepted", "text-emerald-400"],
  REQUIRES_RECONCILIATION: ["Flagged", "text-amber-300"],
  RESOLVED: ["Checked", "text-emerald-400"],
  REJECTED: ["Refused", "text-red-400"],
};

/** Every terminal, when it was last heard of, and what it sent. */
export function Devices({ api, onExpired }: SectionProps) {
  const { data, error } = useServerData(api.devices, onExpired);
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Section
      title="Terminals"
      hint="A terminal that was not seen for a while may still hold sales that were not sent."
      error={error}
      isLoading={!data}
    >
      <ul className="space-y-2">
        {data?.map((device) => (
          <Card key={device.id}>
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="font-bold">
                  {device.name}
                  {device.number !== null && ` (${device.number})`}
                </span>
                <p className="text-zinc-400">
                  {device.isRevoked
                    ? "Disconnected"
                    : device.lastSeenAt
                      ? `Last seen ${new Date(device.lastSeenAt).toLocaleString()}`
                      : "Never seen"}
                </p>
              </div>
              <button
                type="button"
                aria-expanded={openId === device.id}
                onClick={() =>
                  setOpenId(openId === device.id ? null : device.id)
                }
                className={buttonClass}
              >
                {openId === device.id ? "Hide history" : "Show history"}
              </button>
            </div>
            {openId === device.id && (
              <DeviceHistory
                api={api}
                onExpired={onExpired}
                deviceId={device.id}
              />
            )}
          </Card>
        ))}
      </ul>
    </Section>
  );
}

function DeviceHistory({
  api,
  onExpired,
  deviceId,
}: SectionProps & { deviceId: string }) {
  const load = useCallback(() => api.deviceHistory(deviceId), [api, deviceId]);
  const { data, error } = useServerData(load, onExpired);
  if (error) return <p className="text-red-400">{error}</p>;
  if (!data) return <p className="text-zinc-500">Loading...</p>;
  if (data.length === 0) return <p className="text-zinc-400">Nothing sent yet.</p>;
  return (
    <ul className="space-y-1.5 max-h-72 overflow-y-auto">
      {data.map((entry) => {
        const [label, color] = STATUS[entry.status];
        const reason =
          entry.issues.map((issue) => issue.message).join(". ") ||
          entry.message;
        return (
          <li key={entry.id}>
            <span className="text-zinc-400">
              {new Date(entry.createdAt).toLocaleString()}
            </span>{" "}
            {entry.type === "ORDER_SAVED" ? "Order" : "Payment for"} #
            {entry.orderNumber ?? "?"}:{" "}
            <span className={color}>{label}</span>
            {reason && <span className="text-zinc-400"> ({reason})</span>}
          </li>
        );
      })}
    </ul>
  );
}
