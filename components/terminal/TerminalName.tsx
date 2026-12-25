"use client";

import { useTerminal } from "@/lib/catalog/hooks";

/** Which terminal this is, as named under Manager, Terminals. */
export function TerminalName({ className = "" }: { className?: string }) {
  const registration = useTerminal()?.registration;
  if (!registration) return null;
  const { deviceName, deviceNumber } = registration;
  const title = `Terminal: ${deviceName}${deviceNumber ? `, number ${deviceNumber}` : ""}`;
  return (
    <span data-testid="terminal-name" title={title} className={`truncate ${className}`}>
      {deviceName}
    </span>
  );
}
