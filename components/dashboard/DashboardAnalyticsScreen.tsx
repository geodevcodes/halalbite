"use client";
import { useState, useCallback, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ShoppingCart,
  FileText,
  Utensils,
  TrendingDown,
  TrendingUp,
  RefreshCw,
  Printer,
  CreditCard,
  Banknote,
  Clock,
  Hourglass,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { FaMotorcycle } from "react-icons/fa6";
import {
  ManagerSignInForm,
  useManagerSession,
} from "@/components/manager/ManagerSignIn";
import { describeError } from "@/components/manager/shared";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ApiError } from "@/lib/catalog/api";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders/labels";
import { formatMoney } from "@/lib/receipts/receipt";
import { useLocalReport, useRestaurantReport } from "@/lib/reports/hooks";
import type { SalesReport } from "@/lib/reports/sales-report";

const TIMEFRAMES = [
  { days: 1, label: "Today", before: "yesterday at this time" },
  { days: 7, label: "7 days", before: "the 7 days before" },
  { days: 30, label: "30 days", before: "the 30 days before" },
];

type Scope = "terminal" | "restaurant";

const CATEGORY_COLORS = ["#ffd600", "#10b981", "#f97316", "#0ea5e9", "#a855f7"];
const OTHER_COLOR = "#a1a1aa";

const CHANNEL_COLORS: Record<string, string> = {
  "Dine In": "#3b82f6",
  "Take Away": "#f59e0b",
  Delivery: "#10b981",
  "Quick Sales": "#f97316",
};

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

/** The largest categories; the rest becomes one. */
function pickCategories({ categories }: SalesReport) {
  const total = categories.reduce((sum, c) => sum + c.amountMinor, 0);
  const shown = categories
    .slice(0, CATEGORY_COLORS.length)
    .map((category, index) => ({ ...category, color: CATEGORY_COLORS[index] }));
  const rest = categories
    .slice(CATEGORY_COLORS.length)
    .reduce((sum, c) => sum + c.amountMinor, 0);
  if (rest > 0) {
    shown.push({ name: "All others", amountMinor: rest, color: OTHER_COLOR });
  }
  return {
    total,
    slices: shown.map((c) => ({
      ...c,
      share: total > 0 ? c.amountMinor / total : 0,
    })),
  };
}

/** Round steps for the scale, at most five, that reach the highest value. */
function scaleFor(highest: number, smallestStep: number) {
  const rough = Math.max(highest / 4, smallestStep);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((n) => n * power >= rough)! * power;
  const count = Math.max(1, Math.ceil(highest / step));
  return Array.from({ length: count + 1 }, (_, index) => index * step);
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function DashboardAnalyticsScreen() {
  const [days, setDays] = useState<number>(1);
  const [scope, setScope] = useState<Scope>("terminal");
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const { api, message, signIn, signOut, expire } = useManagerSession();

  const handleError = useCallback(
    (cause: unknown) => {
      if (cause instanceof ApiError && cause.status === 401) expire();
      else setError(describeError(cause));
    },
    [expire],
  );
  const local = useLocalReport(days);
  const restaurant = useRestaurantReport(
    scope === "restaurant" ? api : null,
    days,
    handleError,
  );

  // Web Audio click beep
  const playBeep = useCallback((freq = 750, duration = 0.035) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // ignore
    }
  }, []);

  const handleRefresh = async () => {
    playBeep(900, 0.05);
    setError(null);
    setIsRefreshing(true);
    // This terminal's own figures are always current.
    if (scope === "restaurant") await restaurant.reload();
    setIsRefreshing(false);
  };

  const chooseScope = (next: Scope) => {
    playBeep(700, 0.03);
    setError(null);
    setScope(next);
  };

  const { before } = TIMEFRAMES.find((t) => t.days === days)!;
  const report = scope === "terminal" ? local?.report : restaurant.result?.report;

  const pill = (isActive: boolean) =>
    `px-3 py-1 rounded-[3px] transition-all cursor-pointer whitespace-nowrap ${
      isActive
        ? "bg-brand-deep text-white font-semibold shadow-sm"
        : "text-zinc-400 hover:text-ink"
    }`;

  let content: ReactNode;
  if (local?.report === null) {
    content = (
      <div className="py-24 flex flex-col items-center gap-3 text-center text-zinc-400 text-xs">
        <p>Connect this terminal to your restaurant to see its sales.</p>
        <Link href="/terminal" className="text-orange-400 font-semibold">
          Connect terminal
        </Link>
      </div>
    );
  } else if (scope === "restaurant" && !api) {
    content = <ManagerSignInForm message={message} onSignedIn={signIn} />;
  } else if (!report || !local) {
    content = !error && (
      <p className="py-24 text-center text-zinc-400 text-xs">Loading sales...</p>
    );
  } else {
    content = (
      <Report
        key={`${scope} ${days}`}
        report={report}
        days={days}
        before={before}
        currency={local.currency}
      />
    );
  }

  return (
    <div className="min-h-screen w-full bg-page text-ink flex flex-col select-none overflow-x-hidden">
      {/* Top Header Bar */}
      <header className="fixed top-0 left-0 right-0 h-14 bg-panel border-b border-line px-3 sm:px-5 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="w-8 h-8 rounded-md bg-control hover:bg-control-strong text-zinc-300 hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
            title="Return to Dashboard Hub"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-ink tracking-tight flex items-center gap-2">
              <span>Dashboard</span>
            </h1>
          </div>
          <ConnectionIndicator />
        </div>

        {/* Timeframe selector & Actions */}
        <div className="flex items-center gap-2">
          {/* Timeframe pill selector */}
          <div className="flex items-center bg-subtle border border-line-strong rounded-[4px] p-0.5 text-xs font-medium">
            {TIMEFRAMES.map((timeframe) => (
              <button
                key={timeframe.days}
                type="button"
                aria-pressed={days === timeframe.days}
                onClick={() => {
                  playBeep(700, 0.03);
                  setError(null);
                  setDays(timeframe.days);
                }}
                className={pill(days === timeframe.days)}
              >
                {timeframe.label}
              </button>
            ))}
          </div>

          <ThemeToggle className="rounded-[4px]!" />

          {/* Refresh button */}
          <button
            onClick={handleRefresh}
            className="w-8 h-8 rounded-[4px] bg-control hover:bg-control-strong text-zinc-300 hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
            title="Refresh analytics data"
          >
            <RefreshCw
              size={14}
              className={`${isRefreshing ? "animate-spin text-orange-400" : ""}`}
            />
          </button>

          {/* Print report button */}
          <button
            onClick={() => window.print()}
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-control hover:bg-control-strong text-zinc-300 hover:text-ink text-xs font-medium transition-colors cursor-pointer border border-zinc-800"
            title="Print these figures"
          >
            <Printer size={13} />
            <span>Print Report</span>
          </button>
        </div>
      </header>

      {/* Main Content Body */}
      <main className="flex-1 pt-[72px] pb-12 px-5 max-w-7xl w-full mx-auto space-y-5">
        {local?.report !== null && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <div className="flex items-center bg-subtle border border-line-strong rounded-[4px] p-0.5 font-medium">
              <button
                type="button"
                aria-pressed={scope === "terminal"}
                onClick={() => chooseScope("terminal")}
                className={pill(scope === "terminal")}
              >
                This terminal
              </button>
              <button
                type="button"
                aria-pressed={scope === "restaurant"}
                onClick={() => chooseScope("restaurant")}
                className={pill(scope === "restaurant")}
              >
                All terminals
              </button>
            </div>
            <p className="text-zinc-400">
              {scope === "terminal"
                ? "Sales made on this terminal, sent or not."
                : restaurant.result
                  ? `Sales the server has received, at ${new Date(restaurant.result.loadedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
                  : "Sales the server has received from every terminal."}
            </p>
            {scope === "restaurant" && api && (
              <button
                type="button"
                onClick={signOut}
                className="font-semibold text-zinc-300 hover:text-ink cursor-pointer"
              >
                Sign out
              </button>
            )}
          </div>
        )}
        {error && scope === "restaurant" && api && (
          <p role="alert" className="text-xs text-amber-300">
            {error}
          </p>
        )}
        {content}
      </main>
    </div>
  );
}

function Report({
  report,
  days,
  before,
  currency,
}: {
  report: SalesReport;
  days: number;
  /** What the change is measured against. */
  before: string;
  currency: string;
}) {
  const [metricView, setMetricView] = useState<"sales" | "orders">("sales");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const money = (minor: number) => formatMoney(minor, currency);
  const amountOf = (type: string) =>
    report.salesByType.find((entry) => entry.type === type)?.amountMinor ?? 0;
  const { slices, total: categoryTotal } = pickCategories(report);
  const activeSlice = slices.find((slice) => slice.name === activeCategory);
  const mostSold = report.topItems[0]?.quantity ?? 0;

  // SVG Area Chart Calculations
  const chartHeight = 220;
  const chartWidth = 620;
  const padding = { top: 20, right: 25, bottom: 35, left: 45 };
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const plotWidth = chartWidth - padding.left - padding.right;

  const isHourly = days === 1;
  const pointLabel = (at: number) =>
    isHourly
      ? new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : new Date(at).toLocaleDateString([], { day: "numeric", month: "short" });
  const values = report.points.map((point) =>
    metricView === "sales" ? point.amountMinor / 100 : point.orderCount,
  );
  const levels = scaleFor(Math.max(0, ...values), 1);
  const top = levels[levels.length - 1];
  const yOf = (value: number) =>
    chartHeight - padding.bottom - (value / top) * plotHeight;
  // Today's line stops at the current hour.
  const slots = isHourly ? 24 : Math.max(report.points.length, 2);
  const points = report.points.map((data, index) => ({
    x: padding.left + (index / (slots - 1)) * plotWidth,
    y: yOf(values[index]),
    data,
  }));
  const hovered = hoveredIndex === null ? undefined : points[hoveredIndex];
  const labelEvery = Math.ceil(slots / 10);
  const busiest = report.points.reduce(
    (best, point) => (point.amountMinor > best.amountMinor ? point : best),
    report.points[0],
  );

  // Build SVG path string with smooth bezier curves
  let pathD = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cpX = (p0.x + p1.x) / 2;
    pathD += ` C ${cpX} ${p0.y}, ${cpX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  const bottomY = chartHeight - padding.bottom;
  const areaD = `${pathD} L ${points[points.length - 1].x} ${bottomY} L ${points[0].x} ${bottomY} Z`;

  // Donut chart path calculations
  const donutSize = 180;
  const strokeWidth = 26;
  const radius = (donutSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="space-y-5">
        {/* ROW 1: 4 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Card 1: Sales */}
          <div className="p-4 rounded-xl bg-card border border-line-strong hover:border-orange-500/40 transition-all flex flex-col justify-between shadow-sm group">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-ink group-hover:text-orange-400 transition-colors">
                Sales
              </span>
              <Trend
                now={report.salesMinor}
                previous={report.previousSalesMinor}
                before={before}
              />
            </div>
            <div className="flex items-center gap-3 mt-3">
              <div className="w-10 h-10 rounded-full bg-[#ff9800] text-black flex items-center justify-center shrink-0 shadow-md">
                <ShoppingCart size={18} className="stroke-[2.5]" />
              </div>
              <div className="text-base sm:text-xl font-bold font-mono text-ink tracking-tight break-words min-w-0">
                {money(report.salesMinor)}
              </div>
            </div>
          </div>

          {/* Card 2: Invoices */}
          <div className="p-4 rounded-xl bg-card border border-line-strong hover:border-red-500/40 transition-all flex flex-col justify-between shadow-sm group">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-ink group-hover:text-red-400 transition-colors">
                Invoices
              </span>
              <Trend
                now={report.orderCount}
                previous={report.previousOrderCount}
                before={before}
              />
            </div>
            <div className="flex items-center gap-3 mt-3">
              <div className="w-10 h-10 rounded-full bg-[#f44336] text-white flex items-center justify-center shrink-0 shadow-md">
                <FileText size={18} className="stroke-[2.5]" />
              </div>
              <div className="text-base sm:text-xl font-bold font-mono text-ink tracking-tight break-words min-w-0">
                {report.orderCount}
              </div>
            </div>
          </div>

          {/* Card 3: Dine In */}
          <div className="p-4 rounded-xl bg-card border border-line-strong hover:border-blue-500/40 transition-all flex flex-col justify-between shadow-sm group">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-ink group-hover:text-blue-400 transition-colors">
                Dine In
              </span>
              <span className="text-xs font-semibold text-zinc-400">
                {percent(amountOf("Dine In"), report.salesMinor)}%
              </span>
            </div>
            <div className="flex items-center gap-3 mt-3">
              <div className="w-10 h-10 rounded-full bg-[#2196f3] text-white flex items-center justify-center shrink-0 shadow-md">
                <Utensils size={18} className="stroke-[2.5]" />
              </div>
              <div className="text-base sm:text-xl font-bold font-mono text-ink tracking-tight break-words min-w-0">
                {money(amountOf("Dine In"))}
              </div>
            </div>
          </div>

          {/* Card 4: Delivery */}
          <div className="p-4 rounded-xl bg-card border border-line-strong hover:border-emerald-500/40 transition-all flex flex-col justify-between shadow-sm group">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-ink group-hover:text-emerald-400 transition-colors">
                Delivery
              </span>
              <span className="text-xs font-semibold text-zinc-400">
                {percent(amountOf("Delivery"), report.salesMinor)}%
              </span>
            </div>
            <div className="flex items-center gap-3 mt-3">
              <div className="w-10 h-10 rounded-full bg-[#4caf50] text-white flex items-center justify-center shrink-0 shadow-md">
                <FaMotorcycle size={18} />
              </div>
              <div className="text-base sm:text-xl font-bold font-mono text-ink tracking-tight break-words min-w-0">
                {money(amountOf("Delivery"))}
              </div>
            </div>
          </div>
        </div>

        {/* ROW 2: Charts (Sales Area Chart + Total Sales Donut Chart) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* LEFT: Hourly Sales Area Chart (7 cols on lg) */}
          <div className="lg:col-span-8 p-5 rounded-xl bg-card border border-line-strong flex flex-col justify-between shadow-sm">
            {/* Chart Title & Toggle */}
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-bold text-ink tracking-tight">
                  Sales
                </h3>
                <p className="text-[11px] text-zinc-400">
                  {isHourly ? "Paid orders per hour" : "Paid orders per day"}
                  {busiest.amountMinor > 0 &&
                    ` • Busiest: ${pointLabel(busiest.at)}`}
                </p>
              </div>

              {/* View toggle */}
              <div className="flex items-center gap-1 bg-panel border border-line-strong rounded-[3px] p-0.5 text-[11px]">
                <button
                  onClick={() => setMetricView("sales")}
                  className={`px-2 py-0.5 rounded-[2px] transition-colors cursor-pointer ${
                    metricView === "sales"
                      ? "bg-orange-500/20 text-brand font-semibold"
                      : "text-zinc-400 hover:text-ink"
                  }`}
                >
                  Revenue
                </button>
                <button
                  onClick={() => setMetricView("orders")}
                  className={`px-2 py-0.5 rounded-[2px] transition-colors cursor-pointer ${
                    metricView === "orders"
                      ? "bg-orange-500/20 text-brand font-semibold"
                      : "text-zinc-400 hover:text-ink"
                  }`}
                >
                  Orders
                </button>
              </div>
            </div>

            {/* Area Chart SVG */}
            <div className="relative w-full h-[220px]">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="w-full h-full overflow-visible"
              >
                <defs>
                  {/* Glowing orange gradient fill matching screenshot */}
                  <linearGradient
                    id="salesGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#f97316" stopOpacity="0.75" />
                    <stop offset="40%" stopColor="#ea580c" stopOpacity="0.35" />
                    <stop offset="95%" stopColor="#ea580c" stopOpacity="0.0" />
                  </linearGradient>
                  {/* Subtle glow filter */}
                  <filter
                    id="glow"
                    x="-20%"
                    y="-20%"
                    width="140%"
                    height="140%"
                  >
                    <feDropShadow
                      dx="0"
                      dy="2"
                      stdDeviation="3"
                      floodColor="#f97316"
                      floodOpacity="0.4"
                    />
                  </filter>
                </defs>

                {/* Horizontal gridlines */}
                {levels.map(
                  (level) => {
                    const y = yOf(level);
                    return (
                      <g key={level}>
                        <line
                          x1={padding.left}
                          y1={y}
                          x2={chartWidth - padding.right}
                          y2={y}
                          stroke="var(--line-strong)"
                          strokeDasharray="2 2"
                          strokeWidth="1"
                        />
                        <text
                          x={padding.left - 8}
                          y={y + 3.5}
                          fill="var(--color-neutral-500)"
                          fontSize="9"
                          textAnchor="end"
                          fontFamily="monospace"
                        >
                          {compact.format(level)}
                        </text>
                      </g>
                    );
                  },
                )}

                {/* Gradient Fill under curve */}
                <path d={areaD} fill="url(#salesGradient)" />

                {/* Main Stroke line with glowing drop-shadow */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#glow)"
                />

                {/* Data points & X-axis labels */}
                {points.map((pt, i) => (
                  <g key={i}>
                    {/* X-axis tick */}
                    {i % labelEvery === 0 && <text
                      x={pt.x}
                      y={chartHeight - 10}
                      fill="var(--color-neutral-500)"
                      fontSize="10"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      {isHourly
                        ? new Date(pt.data.at).getHours()
                        : pointLabel(pt.data.at)}
                    </text>}

                    {/* Circular Interactive Point */}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={
                        hoveredIndex === i
                          ? 5
                          : pt.data.orderCount > 0
                            ? 3.5
                            : 2
                      }
                      className="transition-all cursor-pointer"
                      fill={pt.data.orderCount > 0 ? "#ff9800" : "var(--line-bold)"}
                      stroke="var(--card)"
                      strokeWidth="1.5"
                      onClick={() => setHoveredIndex(i)}
                      onMouseEnter={() => setHoveredIndex(i)}
                      onMouseLeave={() => setHoveredIndex(null)}
                    />
                  </g>
                ))}
              </svg>

              {/* Hover Tooltip */}
              {hovered && (
                <div
                  className="absolute z-20 bg-panel border border-orange-500/50 text-ink p-2 rounded-lg text-xs shadow-xl pointer-events-none transform -translate-x-1/2 -translate-y-full whitespace-nowrap"
                  style={{
                    left: `${(hovered.x / chartWidth) * 100}%`,
                    top: "30%",
                  }}
                >
                  <div className="font-bold text-orange-400">
                    {pointLabel(hovered.data.at)}
                  </div>
                  <div className="font-mono text-ink">
                    {money(hovered.data.amountMinor)}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {hovered.data.orderCount} order(s)
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Total Sales Category Donut Chart (4 cols on lg) */}
          <div className="lg:col-span-4 p-5 rounded-xl bg-card border border-line-strong flex flex-col justify-between shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-ink tracking-tight">
                Sales by Category
              </h3>
              <p className="text-[11px] text-zinc-400">
                Menu prices, before discounts and tax
              </p>
            </div>

            {/* Central Donut SVG */}
            <div className="flex flex-col items-center justify-center my-2 relative">
              <div className="relative w-[180px] h-[180px] flex items-center justify-center">
                <svg
                  width={donutSize}
                  height={donutSize}
                  className="transform -rotate-90 overflow-visible"
                >
                  {/* Background track circle */}
                  <circle
                    cx={donutSize / 2}
                    cy={donutSize / 2}
                    r={radius}
                    fill="transparent"
                    stroke="var(--line-strong)"
                    strokeWidth={strokeWidth}
                  />

                  {/* Slices */}
                  {slices.map((cat, i) => {
                    const strokeDasharray = `${
                      cat.share * circumference
                    } ${circumference}`;
                    const strokeDashoffset = -slices
                      .slice(0, i)
                      .reduce(
                        (sum, c) => sum + c.share * circumference,
                        0,
                      );

                    return (
                      <circle
                        key={cat.name}
                        cx={donutSize / 2}
                        cy={donutSize / 2}
                        r={radius}
                        fill="transparent"
                        stroke={cat.color}
                        strokeWidth={strokeWidth}
                        strokeDasharray={strokeDasharray}
                        strokeDashoffset={strokeDashoffset}
                        className="transition-all duration-300 cursor-pointer hover:opacity-90"
                        onMouseEnter={() => setActiveCategory(cat.name)}
                        onMouseLeave={() => setActiveCategory(null)}
                      />
                    );
                  })}
                </svg>

                {/* Donut Cutout Center Text */}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center select-none pointer-events-none">
                  <span className="text-base sm:text-lg font-bold font-mono text-ink leading-tight">
                    {money(activeSlice?.amountMinor ?? categoryTotal)}
                  </span>
                  <span className="text-[10px] text-zinc-400 mt-0.5">
                    {activeSlice?.name ?? "All categories"}
                  </span>
                </div>
              </div>
            </div>

            {/* Category Legend */}
            <div className="pt-2 border-t border-line space-y-1.5">
              {slices.length === 0 && (
                <p className="text-xs text-zinc-400">No sales in this time.</p>
              )}
              {slices.map((cat) => (
                <div
                  key={cat.name}
                  className="flex items-center justify-between text-xs cursor-pointer hover:text-ink transition-colors"
                  onMouseEnter={() => setActiveCategory(cat.name)}
                  onMouseLeave={() => setActiveCategory(null)}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-zinc-300 font-medium">
                      {cat.name}
                    </span>
                  </div>
                  <div className="font-mono text-zinc-400">
                    <span className="text-ink font-semibold mr-1.5">
                      {money(cat.amountMinor)}
                    </span>
                    <span>({Math.round(cat.share * 100)}%)</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ROW 3: Outstanding Extensions (Leaderboard, Payment Split, Live Invoices) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Top Selling Menu Items (5 cols) */}
          <div className="lg:col-span-5 p-5 rounded-xl bg-card border border-line-strong space-y-3.5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink tracking-tight">
                  Top Menu Items
                </h3>
                <p className="text-[11px] text-zinc-400">Most ordered dishes</p>
              </div>
              <Sparkles size={16} className="text-amber-400" />
            </div>

            <div className="space-y-3 pt-1">
              {report.topItems.length === 0 && (
                <p className="text-xs text-zinc-400">No sales in this time.</p>
              )}
              {report.topItems.map((item, idx) => (
                <div key={idx} className="space-y-1 text-xs">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-5 h-5 rounded-full bg-zinc-800 text-zinc-300 font-bold text-[10px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="font-medium text-ink truncate">
                        {item.name}
                      </span>
                      <span className="text-zinc-400 shrink-0">
                        × {item.quantity}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-zinc-200 shrink-0 ml-2">
                      {money(item.amountMinor)}
                    </span>
                  </div>
                  {/* Progress Bar */}
                  <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400"
                      style={{ width: `${percent(item.quantity, mostSold)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Invoices & Live Order Activity (7 cols) */}
          <div className="lg:col-span-7 p-5 rounded-xl bg-card border border-line-strong space-y-3.5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink tracking-tight">
                  Recent Invoices
                </h3>
                <p className="text-[11px] text-zinc-400">
                  The latest paid orders
                </p>
              </div>
              <Link
                href="/order-summary"
                className="text-xs text-orange-400 hover:text-orange-300 font-medium flex items-center gap-0.5"
              >
                <span>Order Summary</span>
                <ChevronRight size={14} />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line-strong text-zinc-500 font-medium text-[11px]">
                    <th className="pb-2">Order</th>
                    <th className="pb-2">Channel</th>
                    <th className="pb-2">Customer</th>
                    <th className="pb-2">Method</th>
                    <th className="pb-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {report.recent.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-2.5 text-zinc-400">
                        No sales in this time.
                      </td>
                    </tr>
                  )}
                  {report.recent.map((inv) => (
                    <tr
                      key={inv.id}
                      className="hover:bg-zinc-800/30 transition-colors"
                    >
                      <td className="py-2.5 font-bold font-mono text-ink">
                        #{inv.number}
                        <div className="text-[10px] text-zinc-500 font-normal">
                          {new Date(inv.placedAt).toLocaleString([], {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </td>
                      <td className="py-2.5">
                        <span
                          className="px-2 py-0.5 rounded text-[10px] font-semibold border"
                          style={{
                            backgroundColor: `${CHANNEL_COLORS[inv.type] ?? OTHER_COLOR}15`,
                            color: `color-mix(in srgb, ${CHANNEL_COLORS[inv.type] ?? OTHER_COLOR} var(--accent-text-mix), black)`,
                            borderColor: `${CHANNEL_COLORS[inv.type] ?? OTHER_COLOR}30`,
                          }}
                        >
                          {inv.type}
                        </span>
                      </td>
                      <td className="py-2.5 text-zinc-300 truncate max-w-[120px]">
                        {inv.tableName
                          ? `Table ${inv.tableName}`
                          : inv.customerName || "Walk-in"}
                      </td>
                      <td className="py-2.5 text-zinc-400 font-medium">
                        {PAYMENT_METHOD_LABELS[inv.method]}
                      </td>
                      <td className="py-2.5 font-mono font-bold text-right text-emerald-400">
                        {money(inv.totalMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* ROW 4: Shift Balancing & POS Register Status Bar */}
        <div className="p-4 rounded-xl bg-gradient-to-r from-raised via-card to-card border border-line-strong flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex items-center gap-2">
              <Banknote size={15} className="text-amber-400" />
              <div>
                <span className="text-[10px] text-zinc-400 block leading-tight">
                  Paid in Cash
                </span>
                <span className="font-mono font-bold text-ink">
                  {money(report.cashMinor)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <CreditCard size={15} className="text-blue-400" />
              <div>
                <span className="text-[10px] text-zinc-400 block leading-tight">
                  Card and Transfer, Confirmed
                </span>
                <span className="font-mono font-bold text-ink">
                  {money(report.electronicMinor)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Hourglass size={15} className="text-rose-400" />
              <div>
                <span className="text-[10px] text-zinc-400 block leading-tight">
                  Not Paid or Not Confirmed ({report.waitingCount})
                </span>
                <span className="font-mono font-bold text-ink">
                  {money(report.waitingMinor)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Clock size={15} className="text-emerald-400" />
              <div>
                <span className="text-[10px] text-zinc-400 block leading-tight">
                  Avg Kitchen Prep
                </span>
                <span className="font-mono font-bold text-ink">
                  {report.averagePrepMs === null
                    ? "Not measured yet"
                    : `${Math.max(1, Math.round(report.averagePrepMs / 60_000))} mins`}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/quick-sales"
              className="px-4 py-2 rounded-lg bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer active:scale-95"
            >
              <ShoppingCart size={14} />
              <span>Open POS Register</span>
            </Link>
          </div>
        </div>
    </div>
  );
}

/** The change since the time before. Shows nothing without a comparison. */
function Trend({
  now,
  previous,
  before,
}: {
  now: number;
  previous: number;
  before: string;
}) {
  if (previous === 0) return null;
  const change = Math.round(((now - previous) / previous) * 100);
  const isUp = change >= 0;
  return (
    <span
      title={`Compared with ${before}`}
      className={`text-xs font-semibold flex items-center gap-0.5 ${
        isUp ? "text-emerald-400" : "text-rose-500"
      }`}
    >
      {isUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      <span>{Math.abs(change)}%</span>
    </span>
  );
}
