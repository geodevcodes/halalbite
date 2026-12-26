"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { activateManager, ApiError } from "@/lib/catalog/api";
import { useTerminal } from "@/lib/catalog/hooks";
import { primaryClass } from "./shared";

const MIN_PASSWORD_LENGTH = 12;

const fieldClass =
  "w-full h-11 px-3 rounded-lg border border-zinc-700 bg-panel text-base text-ink placeholder-zinc-500 focus:outline-none focus:border-orange-500 select-text";

/**
 * Where a new manager chooses a password and a PIN with the code from the owner. It needs
 * no connected terminal, and `works-on-phones` lets it open on small screens.
 */
export function ActivateScreen() {
  const [isDone, setIsDone] = useState<boolean>(false);
  return (
    <div className="works-on-phones min-h-screen w-full bg-page text-ink flex flex-col select-none">
      <header className="h-14 bg-panel border-b border-line px-4 flex items-center gap-3 shrink-0">
        <Link
          href="/"
          className="w-8 h-8 rounded-md bg-control hover:bg-control-strong text-zinc-300 hover:text-ink flex items-center justify-center transition-colors"
          title="Return to Dashboard Hub"
        >
          <ArrowLeft size={16} />
        </Link>
        <h1 className="text-sm font-bold">New manager</h1>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </header>
      <main className="flex-1 bg-well p-4 sm:p-6">
        <div className="max-w-md mx-auto rounded-lg bg-raised border border-line-strong p-5">
          {isDone ? <Done /> : <ActivateForm onDone={() => setIsDone(true)} />}
        </div>
      </main>
    </div>
  );
}

function Done() {
  const isConnected = !!useTerminal()?.registration;
  return (
    <div role="status" className="space-y-3 text-xs text-zinc-300">
      <p className="flex items-center gap-2 text-sm font-bold text-emerald-400">
        <CheckCircle2 size={16} />
        Your account is ready
      </p>
      <p>
        <strong>Your PIN</strong> opens the POS on every connected tablet or
        computer, within a minute.{" "}
        {isConnected && (
          <Link href="/" className="text-orange-400 font-semibold">
            Go to the PIN screen
          </Link>
        )}
      </p>
      <p>
        <strong>Your email and password</strong> open the{" "}
        <Link href="/manager" className="text-orange-400 font-semibold">
          Manager page
        </Link>{" "}
        on any phone, tablet or computer. They can also connect a new device for
        taking orders under{" "}
        <Link href="/terminal" className="text-orange-400 font-semibold">
          Terminal
        </Link>
        .
      </p>
    </div>
  );
}

function ActivateForm({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const password = String(values.get("password"));
    if (password !== values.get("repeated")) {
      setError("The two passwords are not the same.");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await activateManager({
        email: String(values.get("email")).trim(),
        code: String(values.get("code")),
        password,
        pin: String(values.get("pin")),
      });
      onDone();
    } catch (cause) {
      setError(describe(cause));
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-sm font-bold">Choose your password and PIN</h2>
        <p className="text-xs text-zinc-400">
          The restaurant&apos;s owner adds you under Manager, Managers, and gives
          you a code.
        </p>
      </div>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Your email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Code from the owner</span>
        <input
          name="code"
          required
          maxLength={20}
          placeholder="XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className={`${fieldClass} font-mono uppercase tracking-widest`}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>New password, at least {MIN_PASSWORD_LENGTH} characters</span>
        <input
          name="password"
          type="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={72}
          autoComplete="new-password"
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>New password again</span>
        <input
          name="repeated"
          type="password"
          required
          maxLength={72}
          autoComplete="new-password"
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>PIN for the tablets and tills, 4 to 8 digits</span>
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          required
          pattern="[0-9]{4,8}"
          title="4 to 8 digits"
          autoComplete="off"
          className={fieldClass}
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className={`${primaryClass} w-full h-11`}
      >
        {isSubmitting ? "Saving..." : "Create my account"}
      </button>
    </form>
  );
}

function describe(error: unknown): string {
  if (!(error instanceof ApiError) || error.status >= 500) {
    return "The server cannot be reached. Check the connection and try again. If the code then no longer works, try to sign in: your account may already be ready.";
  }
  if (error.status === 409) {
    return "Someone already uses this PIN. Choose a different one.";
  }
  if (error.status === 429) return "Too many attempts. Wait a minute.";
  return "The email or code is wrong, or the code no longer works. Ask the owner for a new one.";
}
