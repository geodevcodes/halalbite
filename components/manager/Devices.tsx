"use client";

import React, { useCallback, useState } from "react";
import { useTerminal } from "@/lib/catalog/hooks";
import type { FlaggedSale } from "@/lib/manager/api";
import { operationLabel } from "@/lib/orders/labels";
import {
  Address,
  buttonClass,
  Card,
  ConfirmDelete,
  describeTime,
  fieldClass,
  OneTimeCode,
  primaryClass,
  RenameForm,
  Section,
  useCodeCheck,
  useServerData,
  type SectionProps,
} from "./shared";

const STATUS: Record<FlaggedSale["status"], [string, string]> = {
  SYNCED: ["Accepted", "text-emerald-400"],
  REQUIRES_RECONCILIATION: ["Flagged", "text-amber-300"],
  RESOLVED: ["Checked", "text-emerald-400"],
  REJECTED: ["Refused", "text-red-400"],
};

const UNSENT_WARNING =
  "It is cut off from the restaurant. Sales it has not sent stay on it, and are sent once it is connected again.";
const OWN_WARNING =
  "You are using this terminal. It cannot take orders until it is connected again.";

/** Adds, renames and removes terminals, and shows what each one sent. */
export function Devices({ api, onExpired }: SectionProps) {
  const load = useCallback(
    () => Promise.all([api.devices(), api.deviceInvites()]),
    [api],
  );
  const { data, error, isBusy, change, clearError, reload } = useServerData(
    load,
    onExpired,
  );
  const ownId = useTerminal()?.registration?.deviceId;
  const [newName, setNewName] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [shownCode, setShownCode] = useState<{
    id: string;
    code: string;
  } | null>(null);
  const [devices, invites] = data ?? [[], []];

  // The waiting terminal moves to the others as soon as it is connected.
  useCodeCheck(
    invites.some(({ id }) => id === shownCode?.id),
    reload,
  );

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    const isDone = await change(async () =>
      setShownCode(await api.addDevice(newName.trim())),
    );
    if (isDone) setNewName("");
  };

  return (
    <Section
      title="Terminals"
      hint="Every device that takes orders. One that was not seen for a while may still hold sales that were not sent."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && (
        <form onSubmit={handleAdd} className="flex gap-2">
          <input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="New terminal, such as Bar"
            aria-label="New terminal"
            required
            pattern=".*\S.*"
            title="Type a name"
            maxLength={60}
            className={`${fieldClass} flex-1 min-w-0`}
          />
          <button type="submit" disabled={isBusy} className={primaryClass}>
            Add terminal
          </button>
        </form>
      )}
      <ul className="space-y-2">
        {invites.map((invite) => (
          <Card key={invite.id} name={invite.name}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-full sm:min-w-40 space-y-1">
                <p className="font-bold break-words">{invite.name}</p>
                <p className="text-amber-300">Waiting to be connected</p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void change(async () =>
                    setShownCode(await api.renewDeviceCode(invite.id)),
                  )
                }
                className={buttonClass}
              >
                New code
              </button>
              <ConfirmDelete
                name={invite.name}
                isBusy={isBusy}
                onDelete={() => change(() => api.deleteDeviceInvite(invite.id))}
              />
            </div>
            {shownCode?.id === invite.id ? (
              <OneTimeCode code={shownCode.code}>
                On the new device, open <Address path="/terminal" />, choose
                Connection code and type this. It works once, until{" "}
                {describeTime(invite.expiresAt)}.
              </OneTimeCode>
            ) : (
              <p className="text-zinc-400">
                A code is only shown once. Choose New code to get another.
              </p>
            )}
          </Card>
        ))}
        {devices.map((device) => (
          <Card key={device.id} name={device.name}>
            {editingId === device.id ? (
              <RenameForm
                label="Terminal name"
                currentName={device.name}
                isBusy={isBusy}
                onCancel={() => {
                  clearError();
                  setEditingId(null);
                }}
                onSave={async (name) => {
                  const isDone = await change(() =>
                    api.renameDevice(device.id, name),
                  );
                  if (isDone) setEditingId(null);
                }}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-full sm:min-w-40 space-y-1">
                  <p className="font-bold break-words">
                    {device.name}
                    {device.number !== null && ` (${device.number})`}
                    {device.id === ownId && (
                      <span className="font-normal text-emerald-400">
                        {" "}
                        This terminal
                      </span>
                    )}
                  </p>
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
                  aria-expanded={historyId === device.id}
                  onClick={() =>
                    setHistoryId(historyId === device.id ? null : device.id)
                  }
                  className={buttonClass}
                >
                  {historyId === device.id ? "Hide history" : "Show history"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(device.id)}
                  aria-label={`Rename ${device.name}`}
                  className={buttonClass}
                >
                  Rename
                </button>
                <ConfirmDelete
                  name={device.name}
                  isBusy={isBusy}
                  warning={
                    device.id === ownId
                      ? `${OWN_WARNING} ${UNSENT_WARNING}`
                      : UNSENT_WARNING
                  }
                  onDelete={() => change(() => api.deleteDevice(device.id))}
                />
              </div>
            )}
            {historyId === device.id && (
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
            {operationLabel(entry.type, entry.orderNumber)}:{" "}
            <span className={color}>{label}</span>
            {reason && <span className="text-zinc-400"> ({reason})</span>}
          </li>
        );
      })}
    </ul>
  );
}
