"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  RotateCw,
  Maximize2,
  Minimize2,
  Printer,
  Flame,
  Check,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Search,
  CheckCircle2,
  Clock,
  Sparkles,
  Utensils,
  Bike,
  ShoppingBag,
} from "lucide-react";

import { ReceiptPaper } from "@/components/receipts/ReceiptPaper";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useTerminal } from "@/lib/catalog/hooks";
import { db } from "@/lib/db/pos-db";
import { useKitchen, useKitchenSync } from "@/lib/kitchen/hooks";
import { syncKitchen, type KitchenSyncResult } from "@/lib/kitchen/run";
import {
  finishTicket,
  recallTicket,
  startCooking,
  togglePlated,
  type KitchenItem,
  type KitchenTicket,
} from "@/lib/kitchen/store";
import { printOrder, printReceipt } from "@/lib/receipts/print";
import { buildKitchenPaper } from "@/lib/receipts/receipt";

const ALL_CATEGORIES = "All categories";
const LATE_AFTER_MINUTES = 15;

const REFRESH_RESULTS: Record<KitchenSyncResult, string> = {
  synced: "Orders from all terminals are up to date",
  offline: "No connection. Showing the orders stored on this device",
  revoked: "This terminal was disconnected. A manager has to reconnect it",
  "not-registered": "Connect this terminal first",
  error: "The orders could not be updated. Please try again",
};

const formatWait = (minutes: number) =>
  minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

const formatTime = (time: number) =>
  new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// External clock store for live elapsed time updates (cached to avoid infinite render loop)
let currentClock = 0;
const clockListeners = new Set<() => void>();
let clockInterval: ReturnType<typeof setInterval> | null = null;

function subscribeToClock(callback: () => void) {
  clockListeners.add(callback);
  if (clockListeners.size === 1 && !clockInterval) {
    currentClock = Date.now();
    clockInterval = setInterval(() => {
      currentClock = Date.now();
      clockListeners.forEach((cb) => cb());
    }, 10000);
  }
  return () => {
    clockListeners.delete(callback);
    if (clockListeners.size === 0 && clockInterval) {
      clearInterval(clockInterval);
      clockInterval = null;
    }
  };
}

function getClockSnapshot() {
  if (currentClock === 0) {
    currentClock = Date.now();
  }
  return currentClock;
}

function getClockServerSnapshot() {
  return 0;
}

export function KitchenDisplayScreen() {
  const kitchen = useKitchen();
  useKitchenSync();

  if (kitchen === undefined) {
    return (
      <div className="h-dvh w-full bg-page flex items-center justify-center text-zinc-500 text-xs">
        Loading kitchen orders...
      </div>
    );
  }
  if (kitchen === "not-connected") {
    return (
      <div className="h-dvh w-full bg-page flex flex-col items-center justify-center gap-3 p-6 text-center text-zinc-400 text-xs">
        <ThemeToggle className="absolute! top-3 right-3" />
        <p>Connect this terminal to your restaurant to see its kitchen orders.</p>
        <Link href="/terminal" className="text-orange-400 font-semibold">
          Connect terminal
        </Link>
        <Link href="/" className="text-zinc-300 font-semibold">
          Back to Dashboard
        </Link>
      </div>
    );
  }
  return <KitchenBoard tickets={kitchen} />;
}

function KitchenBoard({ tickets }: { tickets: KitchenTicket[] }) {
  const restaurantName = useTerminal()?.registration?.restaurantName ?? "";
  const [activeTab, setActiveTab] = useState<"open" | "completed">("open");
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORIES);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Active KOT print modal preview
  const [previewKotTicket, setPreviewKotTicket] = useState<KitchenTicket | null>(null);

  // Live timer subscribed via useSyncExternalStore
  const currentMs = useSyncExternalStore(
    subscribeToClock,
    getClockSnapshot,
    getClockServerSnapshot
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  // Web Audio Kitchen Bell chime
  const playKitchenBell = useCallback((type: "start" | "done" | "chime" = "chime") => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      if (type === "start") {
        // High upbeat bell
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } else if (type === "done") {
        // Two-tone double ding
        const playTone = (freq: number, startDelay: number) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, ctx.currentTime + startDelay);
          gain.gain.setValueAtTime(0.15, ctx.currentTime + startDelay);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startDelay + 0.3);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + startDelay);
          osc.stop(ctx.currentTime + startDelay + 0.3);
        };
        playTone(987.77, 0); // B5
        playTone(1318.51, 0.12); // E6
      } else {
        // Soft click
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(650, ctx.currentTime);
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      }
    } catch {
      // Audio autoplay policy fallback
    }
  }, [soundEnabled]);

  // Fullscreen toggle handler
  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    }
  };

  // Listen for fullscreen change event
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Oldest first while open, newest first once completed
  const openTickets = useMemo(() => {
    return tickets.filter((t) => t.status !== "completed");
  }, [tickets]);

  const completedTickets = useMemo(() => {
    return tickets.filter((t) => t.status === "completed").reverse();
  }, [tickets]);

  // Ring for orders that were not waiting before, but not for the first ones.
  const knownOrders = useRef<Set<string> | null>(null);
  useEffect(() => {
    const waiting = openTickets.filter((t) => t.status === "queued");
    const known = knownOrders.current;
    if (known && waiting.some((t) => !known.has(t.orderId))) {
      playKitchenBell("done");
    }
    knownOrders.current = new Set(waiting.map((t) => t.orderId));
  }, [openTickets, playKitchenBell]);

  const categories = useMemo(() => {
    const names = tickets.flatMap((t) => t.items.flatMap((i) => i.category ?? []));
    // The chosen one stays, even after its last order is gone.
    names.push(selectedCategory);
    return [...new Set(names)].filter((name) => name !== ALL_CATEGORIES).sort();
  }, [tickets, selectedCategory]);

  // Visible tickets according to tab, station, and search
  const visibleTickets = useMemo(() => {
    const list = activeTab === "open" ? openTickets : completedTickets;
    return list.filter((t) => {
      // Category filter
      if (selectedCategory !== ALL_CATEGORIES) {
        if (!t.items.some((i) => i.category === selectedCategory)) return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesOrder = t.order.number.includes(q);
        const matchesTable = t.order.tableName?.toLowerCase().includes(q) ?? false;
        const matchesType = t.order.type.toLowerCase().includes(q);
        const matchesItem = t.items.some((i) => i.name.toLowerCase().includes(q));
        const matchesCustomer = t.order.customerName.toLowerCase().includes(q);
        if (!matchesOrder && !matchesTable && !matchesType && !matchesItem && !matchesCustomer) {
          return false;
        }
      }
      return true;
    });
  }, [activeTab, openTickets, completedTickets, selectedCategory, searchQuery]);

  // Counts
  const counts = useMemo(() => {
    return {
      open: openTickets.length,
      completed: completedTickets.length,
      cooking: openTickets.filter((t) => t.status === "cooking").length,
      queued: openTickets.filter((t) => t.status === "queued").length,
    };
  }, [openTickets, completedTickets]);

  // Actions. Each is saved on this device first, and sent afterwards.
  const save = async (step: Promise<void>, message?: string) => {
    try {
      await step;
      if (message) showToast(message);
      void syncKitchen();
    } catch (error) {
      console.error("The kitchen ticket could not be saved:", error);
      showToast("That could not be saved on this device. Please try again");
    }
  };

  const handleStartCooking = ({ orderId, order }: KitchenTicket) => {
    playKitchenBell("start");
    void save(startCooking(db, orderId), `Order #${order.number} cooking started!`);
  };

  const handleMarkDone = (ticket: KitchenTicket) => {
    playKitchenBell("done");
    void save(finishTicket(db, ticket), `Order #${ticket.order.number} marked Ready & Plated!`);
  };

  const handleRecallToKitchen = ({ orderId, order }: KitchenTicket) => {
    playKitchenBell("chime");
    void save(recallTicket(db, orderId), `Order #${order.number} recalled back to Kitchen!`);
  };

  const handleToggleItemReady = (ticket: KitchenTicket, item: KitchenItem) => {
    playKitchenBell("chime");
    void save(togglePlated(db, ticket, item));
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    playKitchenBell("chime");
    showToast(REFRESH_RESULTS[await syncKitchen()]);
    setIsRefreshing(false);
  };

  const handlePrint = ({ orderId, order }: KitchenTicket) => {
    void db.orders.get(orderId).then((own) => {
      // Only this terminal's own orders have a record of what was printed.
      if (own) return printOrder(orderId, "KITCHEN");
      printReceipt({ receipt: buildKitchenPaper(order, restaurantName) });
    });
  };

  // Helper to calculate elapsed minutes
  const getElapsedMinutes = (startMs: number) => {
    if (!currentMs) return 0;
    const diff = Math.max(0, currentMs - startMs);
    return Math.floor(diff / 60000);
  };

  return (
    <div className="min-h-screen bg-page text-ink flex flex-col font-sans select-none">
      {/* Top Header Bar */}
      <header className="min-h-14 bg-inset border-b border-line px-4 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sticky top-0 z-30">
        {/* Left: Back & Title */}
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="w-8 h-8 rounded-[4px] bg-subtle hover:bg-control border border-line-strong flex items-center justify-center text-neutral-300 hover:text-ink transition-colors"
            title="Back to POS Hub"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="text-ink font-bold text-base tracking-wide whitespace-nowrap">
              Kitchen Display
            </h1>
            <span className="hidden lg:inline text-[11px] text-success font-semibold bg-[#22c55e]/10 border border-[#22c55e]/20 px-2 py-0.5 rounded">
              {restaurantName}
            </span>
            <ConnectionIndicator />
          </div>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Open Pill Button (Green when active) */}
          <button
            type="button"
            onClick={() => {
              playKitchenBell("chime");
              setActiveTab("open");
            }}
            className={`px-3.5 py-1.5 rounded-[4px] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === "open"
                ? "bg-[#0daa2b] hover:bg-[#0c9827] text-black shadow-sm"
                : "bg-control hover:bg-control-strong text-neutral-300 border border-line-bold"
            }`}
          >
            <span>Open</span>
            <span>({counts.open})</span>
          </button>

          {/* Completed Pill Button */}
          <button
            type="button"
            onClick={() => {
              playKitchenBell("chime");
              setActiveTab("completed");
            }}
            className={`px-3.5 py-1.5 rounded-[4px] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === "completed"
                ? "bg-[#0daa2b] hover:bg-[#0c9827] text-black shadow-sm"
                : "bg-control hover:bg-control-strong text-neutral-300 border border-line-bold"
            }`}
          >
            <span>Completed</span>
            <span>({counts.completed})</span>
          </button>

          {/* Category Dropdown */}
          <div className="relative">
            <select
              aria-label="Category"
              value={selectedCategory}
              onChange={(e) => {
                playKitchenBell("chime");
                setSelectedCategory(e.target.value);
              }}
              className="bg-raised text-ink px-2.5 py-1.5 rounded-[4px] border border-line-bold text-xs font-medium cursor-pointer focus:outline-none focus:border-brand-deep"
            >
              {[ALL_CATEGORIES, ...categories].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {/* Audio Chime Mute/Unmute */}
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className={`w-8 h-8 rounded-[4px] border flex items-center justify-center transition-colors ${
              soundEnabled
                ? "bg-bar border-line-bold text-success"
                : "bg-card border-line-strong text-neutral-500"
            }`}
            title={soundEnabled ? "Mute Kitchen Chime" : "Enable Kitchen Chime"}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="w-8 h-8 rounded-[4px] bg-subtle hover:bg-control border border-line-strong flex items-center justify-center text-neutral-300 hover:text-ink transition-all disabled:opacity-50"
            title="Refresh tickets from POS"
          >
            <RotateCw
              size={15}
              className={isRefreshing ? "animate-spin text-brand-deep" : ""}
            />
          </button>

          <ThemeToggle className="bg-subtle! hover:bg-control! rounded-[4px]! border border-line-strong" />

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="w-8 h-8 rounded-[4px] bg-subtle hover:bg-control border border-line-strong flex items-center justify-center text-neutral-300 hover:text-ink transition-all"
            title="Toggle Fullscreen Mode"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

      {/* Sub-bar: Kitchen Stats & Search Strip */}
      <div className="bg-inset border-b border-line px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Quick KDS Analytics */}
        <div className="flex items-center gap-3 overflow-x-auto py-0.5">
          <div className="flex items-center gap-1.5 text-neutral-400">
            <span className="w-2 h-2 rounded-full bg-[#ff7800] animate-pulse" />
            <span>Cooking Now:</span>
            <strong className="text-ink">{counts.cooking}</strong>
          </div>
          <span className="text-neutral-700">•</span>
          <div className="flex items-center gap-1.5 text-neutral-400">
            <span className="w-2 h-2 rounded-full bg-neutral-400" />
            <span>In Queue:</span>
            <strong className="text-ink">{counts.queued}</strong>
          </div>
          <span className="text-neutral-700">•</span>
          <div className="flex items-center gap-1.5 text-neutral-400">
            <Clock size={12} className="text-amber-400" />
            <span>Target Prep:</span>
            <strong className="text-success">≤ {LATE_AFTER_MINUTES} mins</strong>
          </div>
        </div>

        {/* Quick Search filter */}
        <div className="relative w-full sm:w-56">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order #, table, item..."
            className="w-full bg-card border border-line-bold text-ink text-xs px-2.5 py-1 pr-7 rounded focus:outline-none focus:border-brand-deep placeholder:text-neutral-500"
          />
          <Search
            size={13}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
          />
        </div>
      </div>

      {/* Main KDS Grid Container */}
      <main className="flex-1 p-4 overflow-y-auto">
        {visibleTickets.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
            {visibleTickets.map((ticket) => {
              const isCooking = ticket.status === "cooking";
              const isCompleted = ticket.status === "completed";
              const isQueued = ticket.status === "queued";
              const elapsedMins = getElapsedMinutes(ticket.waitingSince);
              const { order } = ticket;
              const timeString = formatTime(order.placedAt);
              const isLate = elapsedMins > LATE_AFTER_MINUTES;

              return (
                <div
                  key={ticket.orderId}
                  role="group"
                  aria-label={`Order ${order.number}`}
                  className={`flex flex-col rounded-lg overflow-hidden border shadow-lg transition-all duration-150 ${
                    isCooking
                      ? "border-[#ff7800]/50 ring-1 ring-[#ff7800]/30 bg-card"
                      : isCompleted
                      ? "border-success-line bg-success-soft opacity-90"
                      : "border-line-strong bg-card hover:border-line-bold"
                  }`}
                >
                  {/* Card Header */}
                  <div
                    className={`px-3 py-2.5 flex flex-col justify-between transition-colors ${
                      isCooking
                        ? "bg-[#ff7800] text-black"
                        : isCompleted
                        ? "bg-[#183624] text-white"
                        : "bg-[#858585] light:bg-[#d3ccc2] text-black"
                    }`}
                  >
                    {/* Top Row: Order Title & Red Time Pill + Icon */}
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm sm:text-base tracking-tight leading-none">
                        Order #{order.number}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {/* When the order was taken */}
                        <span className="bg-[#ef4444] light:bg-red-600 text-white font-bold text-[11px] px-2 py-0.5 rounded leading-none shadow-xs">
                          {timeString}
                        </span>

                        {/* Top-Right Icon */}
                        {isCooking ? (
                          <div
                            className="w-5 h-5 flex items-center justify-center text-black"
                            title="Actively Cooking"
                          >
                            <Flame size={18} className="fill-current animate-bounce" />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPreviewKotTicket(ticket)}
                            className="w-5 h-5 flex items-center justify-center text-black hover:opacity-75 transition-opacity"
                            title="Print kitchen order"
                          >
                            <Printer size={16} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Sub Row: who took the order */}
                    <div className="flex items-center justify-between text-[11px] font-semibold mt-1 opacity-90">
                      <span>
                        {ticket.isReopened ? "Items added" : `Taken by ${order.cashierName}`}
                      </span>

                      {/* Live elapsed badge */}
                      {isCooking && (
                        <span className="text-[10px] font-bold bg-black/25 text-white px-1.5 py-0.2 rounded">
                          {formatWait(elapsedMins)} in prep
                        </span>
                      )}
                      {isQueued && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                            isLate ? "bg-red-950 text-red-200" : "bg-black/20 light:bg-black/10 text-[#262626]"
                          }`}
                        >
                          {formatWait(elapsedMins)} ago
                        </span>
                      )}
                      {isCompleted && (
                        <span className="text-[10px] font-bold text-success">
                          Plated ✓
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Channel Strip: Delivery / Take Away / Dine In - T 1 | Terminal */}
                  <div className="px-3 py-1.5 bg-panel border-b border-line flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-ink">
                      {order.type === "Delivery" ? (
                        <>
                          <Bike size={13} className="text-success" />
                          <span>Delivery</span>
                        </>
                      ) : order.type === "Take Away" ? (
                        <>
                          <ShoppingBag size={13} className="text-amber-400" />
                          <span>Take Away</span>
                        </>
                      ) : (
                        <>
                          <Utensils size={13} className="text-sky-400" />
                          <span>
                            {order.tableName ? `${order.type} - ${order.tableName}` : order.type}
                          </span>
                        </>
                      )}
                    </div>

                    <span className="text-neutral-400 text-[11px] font-mono">
                      {order.deviceName}
                    </span>
                  </div>

                  {/* Line Items List */}
                  <div className="p-3 flex-1 flex flex-col gap-2 min-h-[90px] bg-card">
                    {ticket.items.map((item) => {
                      const isItemReady = item.isReady;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={isItemReady}
                          disabled={isCompleted}
                          onClick={() => handleToggleItemReady(ticket, item)}
                          className={`flex w-full items-start justify-between p-1.5 rounded text-left enabled:cursor-pointer transition-all border ${
                            isItemReady
                              ? "bg-neutral-900/40 border-neutral-800 opacity-40 line-through"
                              : "bg-bar hover:bg-control border-line-strong"
                          }`}
                          title={isCompleted ? undefined : "Tap to mark item plated"}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="font-extrabold text-sm text-ink shrink-0">
                              {item.quantity}
                            </span>
                            <div>
                              <div
                                className={`text-xs font-semibold leading-tight ${
                                  isItemReady ? "text-neutral-400" : "text-ink"
                                }`}
                              >
                                {item.name}
                              </div>
                              {item.madeBefore > 0 && (
                                <div className="text-[10px] text-amber-400 font-medium mt-0.5 italic">
                                  * {item.madeBefore} already made
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Item status check circle */}
                          <div className="shrink-0 pt-0.5">
                            {isItemReady ? (
                              <div className="w-4 h-4 rounded-full bg-[#22c55e]/20 text-success flex items-center justify-center">
                                <Check size={10} className="stroke-[3]" />
                              </div>
                            ) : (
                              <div className="w-4 h-4 rounded-full border border-neutral-600 hover:border-[#22c55e]" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Customer Banner */}
                  {order.customerName && (
                    <div className="px-3 py-1 bg-inset border-t border-line text-[10px] text-neutral-400 truncate">
                      Guest: <strong className="text-neutral-200">{order.customerName}</strong>
                    </div>
                  )}

                  {/* Bottom Action Button */}
                  <div className="p-2.5 bg-panel border-t border-line">
                    {isCooking && (
                      <button
                        type="button"
                        onClick={() => handleMarkDone(ticket)}
                        className="w-full py-2.5 rounded-[4px] bg-[#0daa2b] hover:bg-[#0c9827] active:scale-[0.98] text-black font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md"
                      >
                        <Check size={16} className="stroke-[3]" />
                        <span>Mark Done</span>
                      </button>
                    )}

                    {isQueued && (
                      <button
                        type="button"
                        onClick={() => handleStartCooking(ticket)}
                        className="w-full py-2.5 rounded-[4px] bg-[#ff7800] hover:bg-[#ea6d00] active:scale-[0.98] text-black font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md"
                      >
                        <Play size={15} className="fill-current" />
                        <span>Start</span>
                      </button>
                    )}

                    {isCompleted && (
                      <button
                        type="button"
                        onClick={() => handleRecallToKitchen(ticket)}
                        className="w-full py-2 rounded-[4px] bg-info-soft hover:bg-info-soft-strong text-sky-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RotateCcw size={13} />
                        <span>Recall to Kitchen</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="h-96 flex flex-col items-center justify-center text-center p-8">
            <div className="w-16 h-16 rounded-full bg-card border border-line-strong flex items-center justify-center text-neutral-500 mb-3">
              <Sparkles size={28} className="text-success" />
            </div>
            <h2 className="text-base font-bold text-ink">
              No tickets {activeTab === "open" ? "waiting in queue" : "completed yet"}
            </h2>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm">
              {activeTab === "open"
                ? "The kitchen is completely caught up! New orders from every terminal show up here by themselves."
                : "Finished orders of the last 24 hours are kept here."}
            </p>
          </div>
        )}
      </main>

      {/* Print Preview */}
      {previewKotTicket && (
        <div className="fixed inset-0 z-50 bg-scrim backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-card border border-line-strong rounded-lg max-w-sm w-full shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-line-strong bg-bar flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer size={16} className="text-amber-500" />
                <h3 className="text-ink font-bold text-xs">
                  Print kitchen order • #{previewKotTicket.order.number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewKotTicket(null)}
                className="text-neutral-400 hover:text-ink p-1 rounded"
              >
                ✕
              </button>
            </div>

            <div className="p-5 flex justify-center bg-inset light:bg-control">
              <ReceiptPaper
                receipt={buildKitchenPaper(previewKotTicket.order, restaurantName)}
              />
            </div>

            <div className="px-4 py-3 bg-card border-t border-line-strong flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewKotTicket(null)}
                className="px-3 py-1.5 text-xs text-neutral-300 hover:text-ink rounded bg-neutral-800"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  playKitchenBell("chime");
                  handlePrint(previewKotTicket);
                  setPreviewKotTicket(null);
                }}
                className="px-4 py-1.5 text-xs font-bold text-black bg-[#22c55e] hover:bg-[#16a34a] rounded flex items-center gap-1.5"
              >
                <Printer size={13} />
                <span>Print Slip</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-raised text-ink border border-line-bold px-4 py-2 rounded-lg shadow-2xl flex items-center gap-2 text-xs animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 size={15} className="text-success" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
