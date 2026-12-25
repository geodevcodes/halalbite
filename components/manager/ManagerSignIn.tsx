"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/db/pos-db";
import { openManagerSession, type ManagerApi } from "@/lib/manager/api";
import { describeError, fieldClass, primaryClass } from "./shared";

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
    const onActivity = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, IDLE_LIMIT_MS);
    };
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [api, expire]);

  return { api, message, signIn, signOut, expire };
}

export function ManagerSignInForm({
  message,
  onSignedIn,
}: {
  message: string | null;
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
      className="max-w-md mx-auto rounded-lg bg-raised border border-line-strong p-5 space-y-4"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-bold">Manager sign-in</h2>
        <p className="text-xs text-zinc-400">
          Needs a connection. You are signed out when you leave this page.
        </p>
      </div>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Manager email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="off"
          className={`${fieldClass} w-full`}
        />
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Password</span>
        <input
          name="password"
          type="password"
          required
          autoComplete="off"
          className={`${fieldClass} w-full`}
        />
      </label>
      {(error ?? message) && (
        <p role="alert" className="text-xs text-amber-300">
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
      <p className="text-xs text-zinc-400 text-center">
        New manager?{" "}
        <Link href="/activate" className="text-orange-400 font-semibold">
          Set up your account
        </Link>
      </p>
    </form>
  );
}
