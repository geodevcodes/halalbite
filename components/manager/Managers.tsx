"use client";

import React, { useCallback, useState } from "react";
import {
  Address,
  buttonClass,
  Card,
  ConfirmDelete,
  describeTime,
  fieldClass,
  OneTimeCode,
  primaryClass,
  Section,
  type SectionProps,
  useCodeCheck,
  useServerData,
} from "./shared";

/** Lets the owner add managers, who choose their own password, and remove them. */
export function Managers({ api, onExpired }: SectionProps) {
  const load = useCallback(
    () => Promise.all([api.managers(), api.managerInvites()]),
    [api],
  );
  const { data, error, isBusy, change, reload } = useServerData(load, onExpired);
  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [shownCode, setShownCode] = useState<{
    id: string;
    code: string;
  } | null>(null);
  const [managers, invites] = data ?? [[], []];

  // The person moves to the others as soon as they have chosen a password.
  useCodeCheck(
    invites.some(({ id }) => id === shownCode?.id),
    reload,
  );

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    const isDone = await change(async () =>
      setShownCode(await api.addManager(name.trim(), email.trim())),
    );
    if (!isDone) return;
    setName("");
    setEmail("");
  };

  return (
    <Section
      title="Managers"
      hint="They can do everything here except add or remove managers. If someone forgets their password, remove them and add them again."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && (
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Name"
            aria-label="New manager's name"
            required
            pattern=".*\S.*"
            title="Type a name"
            maxLength={60}
            autoComplete="off"
            className={`${fieldClass} flex-1 min-w-32`}
          />
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            placeholder="Email"
            aria-label="New manager's email"
            required
            autoComplete="off"
            className={`${fieldClass} flex-1 min-w-40`}
          />
          <button type="submit" disabled={isBusy} className={primaryClass}>
            Add manager
          </button>
        </form>
      )}
      <ul className="space-y-2">
        {invites.map((invite) => (
          <Card key={invite.id} name={invite.name}>
            <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
              <div className="flex-1 min-w-40 space-y-1">
                <p className="font-bold break-words">{invite.name}</p>
                <p className="text-zinc-400 break-all">{invite.email}</p>
                <p className="text-amber-300">Has not chosen a password yet</p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void change(async () =>
                    setShownCode(await api.renewManagerCode(invite.id)),
                  )
                }
                className={buttonClass}
              >
                New code
              </button>
              <ConfirmDelete
                name={invite.name}
                isBusy={isBusy}
                onDelete={() => change(() => api.deleteManagerInvite(invite.id))}
              />
            </div>
            {shownCode?.id === invite.id ? (
              <OneTimeCode
                code={shownCode.code}
                invitation={`You are invited to manage ${api.restaurantName} on HalalBite.\n\n1. Open ${window.location.origin}/activate\n2. Type your email: ${invite.email}\n3. Type this code: ${shownCode.code}\n\nIt works once, until ${describeTime(invite.expiresAt)}. Do not share it.`}
              >
                Give this code only to {invite.name}. They open{" "}
                <Address path="/activate" />, also on a phone, and choose their
                password. It works once, until {describeTime(invite.expiresAt)}.
              </OneTimeCode>
            ) : (
              <p className="text-zinc-400">
                A code is only shown once. Choose New code to get another.
              </p>
            )}
          </Card>
        ))}
        {managers.map((manager) => (
          <Card key={manager.id} name={manager.name}>
            <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
              <div className="flex-1 min-w-40 space-y-1">
                <p className="font-bold break-words">{manager.name}</p>
                <p className="text-zinc-400 break-all">{manager.email}</p>
              </div>
              {manager.role === "OWNER" ? (
                <span className="font-semibold text-emerald-400">Owner</span>
              ) : (
                <ConfirmDelete
                  name={manager.name}
                  isBusy={isBusy}
                  warning="They can no longer sign in, starting now. Terminals they connected keep working; delete those under Terminals if needed. If they also have a cashier PIN, delete it under Cashiers."
                  onDelete={() => change(() => api.removeManager(manager.id))}
                />
              )}
            </div>
          </Card>
        ))}
      </ul>
    </Section>
  );
}
