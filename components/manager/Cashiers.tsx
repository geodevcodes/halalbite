"use client";

import React, { useState } from "react";
import type { StaffMember } from "@/lib/manager/api";
import {
  buttonClass,
  ConfirmDelete,
  fieldClass,
  primaryClass,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

/** The people who sign in on the terminals with a PIN. */
export function Cashiers({ api, onExpired }: SectionProps) {
  const { data, error, isBusy, change, clearError, reload } = useServerData(
    api.staff,
    onExpired,
  );
  /** Whose form is open; "new" is the form for adding. */
  const [openId, setOpenId] = useState<string | null>(null);

  const open = (id: string | null) => {
    clearError();
    setOpenId(id);
  };
  const save = async (work: () => Promise<unknown>) => {
    if (await change(work)) setOpenId(null);
  };

  return (
    <Section
      title="Cashiers"
      hint="They sign in on every terminal with their own PIN. Terminals learn about a change within a minute, or when they are next online."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && openId === "new" && (
        <div className="rounded-lg bg-raised border border-line-strong p-4">
          <CashierForm
            isBusy={isBusy}
            onCancel={() => open(null)}
            onSave={(name, pin) => save(() => api.addCashier(name, pin))}
          />
        </div>
      )}
      {data && openId !== "new" && (
        <button
          type="button"
          onClick={() => open("new")}
          className={primaryClass}
        >
          Add cashier
        </button>
      )}
      {data?.length === 0 && (
        <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-xs text-zinc-400">
          There are no cashiers yet. Nobody can take orders until you add one.
        </p>
      )}
      {data && data.length > 0 && (
        <ul className="rounded-lg bg-raised border border-line-strong divide-y divide-line-strong text-xs">
          {data.map((person) => (
            <li key={person.id} className="p-3" aria-label={person.name}>
              {openId === person.id ? (
                <CashierForm
                  person={person}
                  isBusy={isBusy}
                  onCancel={() => open(null)}
                  onSave={(name, pin) =>
                    save(() =>
                      api.updateStaff(person.id, { name, pin: pin || undefined }),
                    )
                  }
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-32">
                    <p className="font-semibold break-words">{person.name}</p>
                    {person.role === "MANAGER" && (
                      <p className="text-zinc-400">Manager</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => open(person.id)}
                    aria-label={`Edit ${person.name}`}
                    className={buttonClass}
                  >
                    Edit
                  </button>
                  <ConfirmDelete
                    name={person.name}
                    isBusy={isBusy}
                    warning="Their PIN stops working. Their past sales stay in the reports."
                    onDelete={() => change(() => api.deleteStaff(person.id))}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function CashierForm({
  person,
  isBusy,
  onSave,
  onCancel,
}: {
  /** Left out when someone is added. */
  person?: StaffMember;
  isBusy: boolean;
  onSave: (name: string, pin: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState<string>(person?.name ?? "");
  const [pin, setPin] = useState<string>("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(name.trim(), pin);
      }}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-[11px] text-zinc-400">
          <span>Cashier name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            pattern=".*\S.*"
            title="Type a name"
            maxLength={60}
            autoFocus
            className={`${fieldClass} w-full`}
          />
        </label>
        <label className="block space-y-1 text-[11px] text-zinc-400">
          <span>
            {person
              ? "New PIN (leave empty to keep the old one)"
              : "New PIN (4 to 8 digits)"}
          </span>
          <input
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4,8}"
            title="4 to 8 digits"
            required={!person}
            autoComplete="new-password"
            className={`${fieldClass} w-full`}
          />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={isBusy} className={primaryClass}>
          Save cashier
        </button>
        <button type="button" onClick={onCancel} className={buttonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}
