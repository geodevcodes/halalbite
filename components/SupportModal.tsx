"use client";

import React from "react";
import { X, Headphones } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { useTerminal } from "@/lib/catalog/hooks";
import { useConnection, type ConnectionState } from "@/lib/connection/hooks";

interface SupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  type?: "support" | "whatsapp";
}

export function SupportModal({ isOpen, onClose, type = "support" }: SupportModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-md bg-subtle border border-zinc-800 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-card">
          <div className="flex items-center gap-2.5">
            {type === "whatsapp" ? (
              <FaWhatsapp className="text-success text-xl" />
            ) : (
              <Headphones className="text-emerald-400" size={20} />
            )}
            <h3 className="text-base font-semibold text-zinc-100">
              {type === "whatsapp" ? "WhatsApp POS Support" : "Terminal Helpdesk & Diagnostics"}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-ink hover:bg-zinc-800 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 text-sm">
          {type === "whatsapp" ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#25D366]/10 border border-[#25D366]/20 flex items-start gap-3">
                <FaWhatsapp className="text-success text-3xl shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-zinc-100">Direct WhatsApp Assistance</div>
                  <p className="text-xs text-zinc-300">
                    Connect with your HalalBite store setup specialist or restaurant manager directly on WhatsApp.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <a
                  href="https://wa.me/?text=Hello%20HalalBite%20POS%20Support%2C%20I%20need%20assistance%20with%20my%20offline%20terminal."
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2.5 px-4 rounded-lg bg-[#25D366] hover:bg-[#20ba59] text-black font-semibold flex items-center justify-center gap-2 transition-colors shadow-md"
                >
                  <FaWhatsapp size={18} />
                  Start WhatsApp Chat
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <Diagnostics />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-card border-t border-zinc-800 text-right">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded-lg bg-zinc-800 hover:bg-zinc-700 text-ink transition-colors"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}

const CONNECTIONS: Record<ConnectionState, string> = {
  ONLINE: "Online",
  OFFLINE: "Offline",
  SYNCING: "Syncing",
  SYNC_ERROR: "Sync problem",
};

/** What support asks for first. */
function Diagnostics() {
  const registration = useTerminal()?.registration;
  const connection = useConnection();
  if (!registration || !connection) return null;
  const { sales, state } = connection;
  const rows = [
    ["Restaurant", registration.restaurantName],
    ["Terminal", registration.deviceName],
    ["Terminal number", String(registration.deviceNumber ?? "Not given yet")],
    ["Connection", CONNECTIONS[state]],
    ["Orders to send", String(sales.waitingOrderCount)],
    ["Refused by the server", String(sales.failed.length)],
    [
      "Menu last updated",
      registration.lastSyncedAt
        ? new Date(registration.lastSyncedAt).toLocaleString()
        : "Not yet",
    ],
  ];
  return (
    <dl className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 text-xs divide-y divide-zinc-800">
      {rows.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 py-1.5">
          <dt className="text-zinc-400">{name}</dt>
          <dd className="font-medium text-right break-words min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
