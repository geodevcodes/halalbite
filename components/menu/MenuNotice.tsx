"use client";

import type { ReactNode } from "react";
import { UtensilsCrossed } from "lucide-react";

export function MenuNotice({
  title,
  canRetry,
  children,
}: {
  title: string;
  canRetry?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="min-h-dvh grid place-items-center p-8 text-center">
      <div className="max-w-xs space-y-3">
        <UtensilsCrossed size={36} className="mx-auto text-accent" aria-hidden />
        <h1 className="font-display text-2xl font-extrabold">{title}</h1>
        <p className="text-muted">{children}</p>
        {canRetry && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 h-12 px-6 rounded-full bg-accent text-on-accent font-semibold cursor-pointer"
          >
            Try again
          </button>
        )}
      </div>
    </main>
  );
}
