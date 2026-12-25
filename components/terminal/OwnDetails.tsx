"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useCashier } from "@/lib/session/hooks";
import {
  changeOwnDetails,
  type OwnDetailsFailure,
} from "@/lib/session/own-details";
import { fieldClass } from "./styles";

/** Lets the signed-in cashier change their own name and PIN. */
export function OwnDetails() {
  const cashier = useCashier();
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  if (cashier.status !== "signed-in" && cashier.status !== "signed-out") {
    return null;
  }

  return (
    <section
      aria-label="Your name and PIN"
      className="rounded-lg bg-raised border border-line-strong p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-bold">Your name and PIN</h2>
        {cashier.status === "signed-in" && !isOpen && (
          <button
            type="button"
            onClick={() => {
              setIsSaved(false);
              setIsOpen(true);
            }}
            className="text-xs font-semibold text-orange-400 hover:text-orange-300 cursor-pointer"
          >
            Change
          </button>
        )}
      </div>
      {cashier.status === "signed-out" && (
        <p className="text-xs text-zinc-400">
          <Link href="/" className="text-orange-400 font-semibold">
            Sign in with your PIN
          </Link>{" "}
          first, then come back here to change your name or PIN.
        </p>
      )}
      {cashier.status === "signed-in" && !isOpen && (
        <p className="text-xs text-zinc-400">
          Signed in as{" "}
          <span className="text-ink font-medium">{cashier.name}</span>
        </p>
      )}
      {isSaved && (
        <p role="status" className="text-xs text-emerald-400">
          Saved. Other terminals learn about it within a minute, or when they
          are next online.
        </p>
      )}
      {cashier.status === "signed-in" && isOpen && (
        <OwnDetailsForm
          currentName={cashier.name}
          onClose={(saved) => {
            setIsSaved(saved);
            setIsOpen(false);
          }}
        />
      )}
    </section>
  );
}

const pinProps = {
  type: "password",
  inputMode: "numeric",
  pattern: "[0-9]{4,8}",
  title: "4 to 8 digits",
  maxLength: 8,
  autoComplete: "off",
  className: fieldClass,
} as const;

function OwnDetailsForm({
  currentName,
  onClose,
}: {
  currentName: string;
  onClose: (isSaved: boolean) => void;
}) {
  const [name, setName] = useState<string>(currentName);
  const [newPin, setNewPin] = useState<string>("");
  const [repeatedPin, setRepeatedPin] = useState<string>("");
  const [currentPin, setCurrentPin] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const hasChange = name.trim() !== currentName || newPin !== "";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPin && newPin !== repeatedPin) {
      setError("The two new PINs are not the same.");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const result = await changeOwnDetails({
        currentPin,
        name: name.trim(),
        newPin,
      });
      if (result.status === "saved") return onClose(true);
      setError(describe(result));
      setCurrentPin("");
    } catch (cause) {
      console.error("Changing the details failed:", cause);
      setError("That did not work. Please try again.");
    }
    setIsSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Your name</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          pattern=".*\S.*"
          title="Type a name"
          maxLength={60}
          autoComplete="off"
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>New PIN, 4 to 8 digits (leave empty to keep yours)</span>
        <input
          {...pinProps}
          value={newPin}
          onChange={(event) => setNewPin(event.target.value)}
        />
      </label>
      {newPin && (
        <label className="block space-y-1 text-[11px] text-zinc-400">
          <span>New PIN again</span>
          <input
            {...pinProps}
            value={repeatedPin}
            onChange={(event) => setRepeatedPin(event.target.value)}
            required
          />
        </label>
      )}
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>PIN you use now</span>
        <input
          {...pinProps}
          value={currentPin}
          onChange={(event) => setCurrentPin(event.target.value)}
          required
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isSaving || !hasChange}
          className="flex-1 py-2.5 rounded-[3px] bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Save changes"}
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={() => onClose(false)}
          className="flex-1 py-2.5 rounded-[3px] bg-control hover:bg-control-strong text-ink font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function describe(result: OwnDetailsFailure): string {
  switch (result.status) {
    case "wrong-pin":
      return "The PIN you use now is not right.";
    case "locked": {
      const minutes = Math.ceil((result.until - Date.now()) / 60_000);
      return `Too many attempts. Try again in ${minutes} min.`;
    }
    case "too-many":
      return "Too many attempts. Try again in 10 minutes.";
    case "pin-taken":
      return "Choose a different new PIN.";
    case "offline":
      return "The server cannot be reached. This needs a connection. If your old PIN stops working, the change was saved: use the new one.";
    case "signed-out":
      return "You were signed out. Sign in again first.";
    case "disconnected":
    case "not-connected":
      return "This terminal was disconnected. A manager has to connect it first.";
    case "error":
      return "That did not work. Please try again.";
  }
}
