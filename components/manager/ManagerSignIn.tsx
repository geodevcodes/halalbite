"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/db/pos-db";
import { openManagerSession, type ManagerApi } from "@/lib/manager/api";
import { displayFont } from "@/components/brand/font";
import { describeError, fieldClass, labelClass, primaryClass } from "./shared";

const IDLE_LIMIT_MS = 10 * 60_000;

/**
 * A manager's sign-in. It is only kept in memory: leaving the page or doing
 * nothing for a while ends it.
 */
export function useManagerSession() {
  const [api, setApi] = useState<ManagerApi | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const signIn = useCallback((session: ManagerApi) => {
    setMessage(null);
    setApi(session);
  }, []);
  const signOut = useCallback(() => {
    setMessage(null);
    setApi(null);
  }, []);
  const expire = useCallback(() => {
    setApi(null);
    setMessage("Please sign in again.");
  }, []);

  useEffect(() => () => setApi(null), []);

  useEffect(() => {
    if (!api) return;
    let timer = setTimeout(expire, IDLE_LIMIT_MS);
    let lastActiveAt = Date.now();
    const onActivity = () => {
      clearTimeout(timer);
      // Timers stand still while a phone is locked, but the clock does not.
      if (Date.now() - lastActiveAt >= IDLE_LIMIT_MS) return expire();
      lastActiveAt = Date.now();
      timer = setTimeout(expire, IDLE_LIMIT_MS);
    };
    const onReturn = () => {
      if (Date.now() - lastActiveAt >= IDLE_LIMIT_MS) expire();
    };
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [api, expire]);

  return { api, message, signIn, signOut, expire };
}

export function ManagerSignInForm({
  message,
  isOwnDevice = false,
  onSignedIn,
}: {
  message: string | null;
  /** Not a terminal, so nobody else is likely to use it. */
  isOwnDevice?: boolean;
  onSignedIn: (api: ManagerApi) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError(null);
    setIsSubmitting(true);
    try {
      onSignedIn(
        await openManagerSession(
          db,
          String(values.get("email")),
          String(values.get("password")),
        ),
      );
    } catch (cause) {
      setError(describeError(cause));
      form.reset();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-md mx-auto rounded-xl bg-raised border border-line-strong p-5 sm:p-7 space-y-5"
    >
      <div className="space-y-1">
        <h2 className={`${displayFont.className} text-3xl tracking-tight`}>
          Manager sign-in
        </h2>
        <p className="text-sm text-zinc-400">
          {isOwnDevice
            ? "For the owner and managers, on any phone, tablet or computer. "
            : "Needs a connection. "}
          You are signed out when you leave this page.
        </p>
      </div>
      <label className={labelClass}>
        <span>Manager email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete={isOwnDevice ? "username" : "off"}
          className={`${fieldClass} w-full`}
        />
      </label>
      <label className={labelClass}>
        <span>Password</span>
        <input
          name="password"
          type="password"
          required
          autoComplete={isOwnDevice ? "current-password" : "off"}
          className={`${fieldClass} w-full`}
        />
      </label>
      {(error ?? message) && (
        <p role="alert" className="text-sm text-amber-300">
          {error ?? message}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className={`${primaryClass} w-full`}
      >
        {isSubmitting ? "Signing in..." : "Sign in"}
      </button>
      <p className="text-sm text-zinc-400 text-center">
        New manager?{" "}
        <Link href="/activate" className="text-orange-400 font-semibold">
          Set up your account
        </Link>
      </p>
      {isOwnDevice && (
        <p className="text-sm text-zinc-400 text-center">
          Taking orders on this device?{" "}
          <Link href="/terminal" className="text-orange-400 font-semibold">
            Connect it as a terminal
          </Link>
        </p>
      )}
    </form>
  );
}
