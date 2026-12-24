"use client";

import React from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

const DURATION_MS = 380;

/** Switches between light and dark. This device remembers the choice. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  const handleToggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    const next = resolvedTheme === "light" ? "dark" : "light";
    const root = document.documentElement;
    const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || isStill) {
      setTheme(next);
      return;
    }

    const box = event.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(
      Math.max(x, innerWidth - x),
      Math.max(y, innerHeight - y),
    );
    root.classList.add("theme-changing");
    const transition = document.startViewTransition(() =>
      flushSync(() => setTheme(next)),
    );
    transition.ready
      .then(() =>
        root.animate(
          {
            clipPath: [
              `circle(0 at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: DURATION_MS,
            easing: "ease-in-out",
            pseudoElement: "::view-transition-new(root)",
          },
        ),
      )
      // The browser may skip the animation; the theme still changes.
      .catch(() => {});
    transition.finished.finally(() => root.classList.remove("theme-changing"));
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={`relative w-8 h-8 pointer-coarse:w-9 pointer-coarse:h-9 shrink-0 rounded-md bg-control hover:bg-control-strong text-zinc-400 hover:text-ink flex items-center justify-center transition-colors cursor-pointer ${className}`}
      title="Switch between light and dark"
      aria-label="Switch between light and dark mode"
    >
      {/* CSS picks the icon, so it is right before React starts. */}
      <Sun
        size={16}
        className="absolute transition-transform duration-300 light:scale-0 light:-rotate-90"
      />
      <Moon
        size={16}
        className="absolute transition-transform duration-300 scale-0 rotate-90 light:scale-100 light:rotate-0"
      />
    </button>
  );
}
