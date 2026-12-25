"use client";

import React, { useState } from "react";
import Link from "next/link";
import { syncCatalog } from "@/lib/catalog/sync";
import {
  fieldClass,
  primaryClass,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

/** Lets the owner or manager who is signed in choose the PIN for terminals. */
export function MyPin({ api, onExpired }: SectionProps) {
  const { data, error, isBusy, change, reload } = useServerData(
    api.myPin,
    onExpired,
  );
  const [pin, setPin] = useState<string>("");
  const [isSaved, setIsSaved] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaved(false);
    if (!(await change(() => api.setMyPin(pin)))) return;
    setPin("");
    setIsSaved(true);
    // So that it works on this terminal at once.
    await syncCatalog();
  };

  return (
    <Section
      title="My PIN"
      hint="Type it on the PIN screen of any terminal to open the POS. These Manager pages still ask for your email and password."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg bg-raised border border-line-strong p-4 space-y-3 text-xs"
        >
          <p className={data.hasPin ? "text-emerald-400" : "text-amber-300"}>
            {data.hasPin ? "You have a PIN." : "You have no PIN yet."}
          </p>
          <label className="block space-y-1 text-[11px] text-zinc-400">
            <span>New PIN (4 to 8 digits)</span>
            <input
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,8}"
              title="4 to 8 digits"
              required
              autoComplete="off"
              className={`${fieldClass} w-full`}
            />
          </label>
          <button type="submit" disabled={isBusy} className={primaryClass}>
            Save PIN
          </button>
          {isSaved && (
            <p role="status" className="text-zinc-300">
              Saved. Other terminals receive it within a minute.{" "}
              <Link href="/" className="text-orange-400 font-semibold">
                Go to the PIN screen
              </Link>
            </p>
          )}
        </form>
      )}
    </Section>
  );
}
