"use client";

import { useEffect } from "react";
import { onReconnected } from "@/lib/connection/status";
import { sendLeftovers } from "@/lib/kitchen/run";

const CHECK_INTERVAL_MS = 30_000;

/**
 * Sends kitchen steps that were still waiting when the kitchen screen was
 * closed. Shows nothing.
 */
export function KitchenSync() {
  useEffect(() => {
    void sendLeftovers();
    const interval = setInterval(() => void sendLeftovers(), CHECK_INTERVAL_MS);
    const stopListening = onReconnected(() => void sendLeftovers());
    return () => {
      clearInterval(interval);
      stopListening();
    };
  }, []);

  return null;
}
