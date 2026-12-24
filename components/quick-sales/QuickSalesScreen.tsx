"use client";

import { useState, useMemo, useCallback, useRef, startTransition } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Search,
  ArrowLeft,
  User,
  RotateCcw,
  MoreVertical,
  Banknote,
  CreditCard,
  Plus,
  Minus,
  Trash2,
  Image as ImageIcon,
  CheckCircle2,
  Printer,
  Utensils,
} from "lucide-react";
import { CategoryType, MenuItem, OrderItem } from "./types";
import { PaymentScreen } from "./PaymentScreen";
import { useMenu, type Menu } from "@/lib/catalog/hooks";
import { ConnectionIndicator } from "@/components/sync/ConnectionIndicator";
import { printOrder } from "@/lib/receipts/print";
import { TerminalBadge } from "@/components/terminal/TerminalBadge";
import { db, type LocalOrder, type OrderType } from "@/lib/db/pos-db";
import { useSavedOrder, type SavedOrder } from "@/lib/orders/hooks";
import { customerLabel } from "@/lib/orders/labels";
import { saveTicket, type Tender } from "@/lib/orders/store";
import { calculateTotals, fromMinor, toMinor } from "@/lib/orders/totals";
import { PendingPayment } from "./PendingPayment";
import { describeSaveError } from "./saveError";
import { ThemeToggle } from "@/components/ThemeToggle";

export function QuickSalesScreen() {
  const menu = useMenu();
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = searchParams.get("order");
  const savedOrder = useSavedOrder(orderId);
  const [ticketCount, setTicketCount] = useState<number>(0);

  if (menu === "loading" || savedOrder === undefined) {
    return (
      <div className="h-dvh w-full bg-page flex items-center justify-center text-zinc-500 text-xs">
        Loading Quick Sales...
      </div>
    );
  }
  if (menu === "not-downloaded") {
    return (
      <div className="h-dvh w-full bg-page flex flex-col items-center justify-center gap-3 text-zinc-400 text-xs">
        <p>The menu has not finished downloading to this terminal.</p>
        <Link href="/terminal" className="text-orange-400 font-semibold">
          Open terminal settings
        </Link>
      </div>
    );
  }
  if (menu.source === "demo") return <OrderEntry menu={menu} order={null} />;

  if (orderId && !savedOrder) {
    return (
      <div className="h-dvh w-full bg-page flex flex-col items-center justify-center gap-3 text-zinc-400 text-xs">
        <p>This order is not on this terminal.</p>
        <Link href="/quick-sales" className="text-orange-400 font-semibold">
          Start a new order
        </Link>
      </div>
    );
  }

  // The key starts an empty ticket for every sale, table and saved order. Menu
  // updates keep the open ticket, with the prices it was started with.
  return (
    <Ticket
      key={`${searchParams}#${ticketCount}`}
      menu={menu}
      order={savedOrder}
      onFinished={(next) => {
        // Together, so the finished order does not flash up again in between.
        startTransition(() => {
          setTicketCount((count) => count + 1);
          if (next) router.push(next);
        });
      }}
    />
  );
}

/** Shows what can be done with an order, judged when it is opened. */
function Ticket(
  props: OrderEntryProps & { onFinished: (next?: string) => void },
) {
  const currentStatus = props.order?.order.status;
  const [status, setStatus] = useState(currentStatus);
  // The payment failed, so the order can be paid again. Changes in the other
  // direction come from this ticket itself, which shows its own confirmation.
  if (status === "AWAITING_PAYMENT" && currentStatus === "OPEN") {
    setStatus("OPEN");
  }
  // A manager confirmed the payment while this was open.
  if (status === "AWAITING_PAYMENT" && currentStatus === "PAID") {
    setStatus("PAID");
  }
  if (props.order && status === "AWAITING_PAYMENT") {
    return <PendingPayment saved={props.order} />;
  }
  if (props.order && status === "PAID") {
    return (
      <div className="h-dvh w-full bg-page flex flex-col items-center justify-center gap-3 text-zinc-400 text-xs">
        <p>Order #{props.order.order.number} is already paid.</p>
        <Link href="/quick-sales" className="text-orange-400 font-semibold">
          Start a new order
        </Link>
      </div>
    );
  }
  return <OrderEntry {...props} />;
}

interface OrderEntryProps {
  menu: Menu;
  /** The saved order being changed or paid, or null for a new one. */
  order: SavedOrder | null;
  /** Ends this ticket after it is saved. The demo has nothing to save. */
  onFinished?: (next?: string) => void;
}

function OrderEntry({ menu, order: openedOrder, onFinished }: OrderEntryProps) {
  // What was on screen when the ticket opened. Later changes made in another
  // window are refused when saving instead of appearing under the cashier.
  const [opened] = useState<SavedOrder | null>(openedOrder);
  const [ticketId] = useState<string>(
    () => opened?.order.localId ?? crypto.randomUUID(),
  );
  const isDemo = menu.source === "demo";
  // Items keep the price they were added at, even if the menu changes later.
  const [catalogRevision] = useState(menu.revision);
  const [selectedCategory, setActiveCategory] = useState<CategoryType>("All");
  // Falls back to "All" if a menu update removes the selected category.
  const activeCategory = menu.categories.includes(selectedCategory)
    ? selectedCategory
    : "All";
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [orderItems, setOrderItems] = useState<OrderItem[]>(
    // The demo starts with one item on the ticket (Jollof Rice and Chicken)
    isDemo
      ? [{ menuItem: menu.items[0], quantity: 1 }]
      : (opened?.items ?? []).map((item) => ({
          menuItem: {
            id: item.productId,
            name: item.name,
            category: "",
            price: fromMinor(item.unitPriceMinor),
          },
          quantity: item.quantity,
        })),
  );
  const [demoOrderNumber, setOrderNumber] = useState<number>(8);
  const [discountBps, setDiscountBps] = useState<number>(
    opened?.order.discountBps ?? 0,
  );
  const [finished, setFinished] = useState<LocalOrder | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const isSavingRef = useRef<boolean>(false);
  const orderNumber: string | number = isDemo
    ? demoOrderNumber
    : (finished?.number ?? opened?.order.number ?? "New");

  // Read URL query parameters reactively
  const searchParams = useSearchParams();
  const paramMode = searchParams.get("mode");
  const paramTable = searchParams.get("table");
  const paramCustomer = searchParams.get("customer");
  const paramPhone = searchParams.get("phone");

  // Derive order type from URL parameters
  const urlOrderType = useMemo(() => {
    if (paramTable || paramMode === "dine-in") return "Dine In";
    if (paramMode === "takeaway" || paramMode === "take-away")
      return "Take Away";
    if (paramMode === "delivery") return "Delivery";
    return "Quick Sales";
  }, [paramTable, paramMode]);

  // Derive customer label from URL parameters
  const urlCustomerName = useMemo(() => {
    if (paramTable) {
      return paramTable.startsWith("T") ? `Table ${paramTable}` : paramTable;
    }
    if (paramCustomer) {
      const decoded = decodeURIComponent(paramCustomer);
      return paramPhone
        ? `${decoded} | ${decodeURIComponent(paramPhone)}`
        : decoded;
    }
    if (paramMode === "takeaway" || paramMode === "take-away")
      return "Take Away Customer";
    if (paramMode === "delivery") return "Delivery Customer";
    return "Cash Customer";
  }, [paramTable, paramCustomer, paramPhone, paramMode]);

  // Support manual overrides if cashier edits them
  const [customOrderType, setCustomOrderType] = useState<string | null>(null);
  const [customCustomerName, setCustomCustomerName] = useState<string | null>(
    null,
  );

  const orderType = customOrderType ?? opened?.order.type ?? urlOrderType;
  const isTableOrder = orderType === "Dine In";
  const details = {
    type: orderType as OrderType,
    tableId: isTableOrder
      ? (opened?.order.tableId ?? searchParams.get("tableId"))
      : null,
    tableName: isTableOrder ? (opened?.order.tableName ?? paramTable) : null,
    customerName:
      customCustomerName ?? opened?.order.customerName ?? paramCustomer ?? "",
    customerPhone: opened?.order.customerPhone ?? paramPhone ?? "",
  };
  const customerName = isDemo
    ? (customCustomerName ?? urlCustomerName)
    : customerLabel(details);

  const [isCustomerModalOpen, setIsCustomerModalOpen] =
    useState<boolean>(false);
  const [customerInput, setCustomerInput] = useState<string>("");
  const [orderTypeInput, setOrderTypeInput] = useState<string>("Quick Sales");

  // Payment view toggle state (Screenshot 2)
  const [isPaymentViewOpen, setIsPaymentViewOpen] = useState<boolean>(false);
  const [quickPaySuccess, setQuickPaySuccess] = useState<boolean>(false);
  const [orderPlacedSuccess, setOrderPlacedSuccess] = useState<boolean>(false);
  const router = useRouter();

  // Play subtle POS beep
  const playBeep = useCallback((freq = 800, duration = 0.035) => {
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
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // ignore
    }
  }, []);

  // Filtered menu items
  const filteredItems = useMemo(() => {
    return menu.items.filter((item) => {
      const matchesCategory =
        activeCategory === "All" || item.category === activeCategory;
      const matchesSearch = item.name
        .toLowerCase()
        .includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [menu.items, activeCategory, searchQuery]);

  // Group items by category when "All" is active
  const groupedCategories = useMemo(() => {
    // Sections appear in the order the menu lists them
    const categories = [...new Set(filteredItems.map((i) => i.category))];
    return categories
      .map((cat) => ({
        category: cat,
        items: filteredItems.filter((i) => i.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredItems]);

  // Add item to cart
  const handleAddItem = (item: MenuItem) => {
    playBeep(900, 0.035);
    setOrderItems((prev) => {
      const existing = prev.find((oi) => oi.menuItem.id === item.id);
      if (existing) {
        return prev.map((oi) =>
          oi.menuItem.id === item.id
            ? { ...oi, quantity: oi.quantity + 1 }
            : oi,
        );
      }
      return [...prev, { menuItem: item, quantity: 1 }];
    });
  };

  // Modify quantity
  const handleUpdateQuantity = (itemId: string, delta: number) => {
    playBeep(650, 0.03);
    setOrderItems(
      (prev) =>
        prev
          .map((oi) => {
            if (oi.menuItem.id === itemId) {
              const newQty = oi.quantity + delta;
              return newQty > 0 ? { ...oi, quantity: newQty } : null;
            }
            return oi;
          })
          .filter(Boolean) as OrderItem[],
    );
  };

  // Remove item
  const handleRemoveItem = (itemId: string) => {
    playBeep(450, 0.05);
    setOrderItems((prev) => prev.filter((oi) => oi.menuItem.id !== itemId));
  };

  // Clear ticket
  const handleClearCart = () => {
    playBeep(500, 0.06);
    setOrderItems([]);
  };

  // Financial Calculations. A saved order keeps the tax rate it was made with.
  const pricing = opened?.order ?? menu.pricing;
  const lines = orderItems.map(({ menuItem, quantity }) => ({
    productId: menuItem.id,
    name: menuItem.name,
    unitPriceMinor: toMinor(menuItem.price),
    quantity,
  }));
  const totals = calculateTotals(lines, pricing, discountBps);
  const subTotal = fromMinor(totals.subtotalMinor);
  const discount = fromMinor(totals.discountMinor);
  const tax = fromMinor(totals.taxMinor);
  const grandTotal = fromMinor(totals.totalMinor);
  const handlePrint = (kind: "RECEIPT" | "KITCHEN") => {
    if (isDemo) window.print();
    else void printOrder(ticketId, kind);
  };

  const hasItems = orderItems.length > 0;

  // Only what this ticket adds: the rest of a saved order already left the stock
  const shortages =
    finished || isSaving || menu.stockPolicy === "ALLOW"
      ? []
      : lines.flatMap(({ productId, name, quantity }) => {
          const left = menu.items.find((item) => item.id === productId)?.stock;
          const taken =
            opened?.items.find((item) => item.productId === productId)
              ?.quantity ?? 0;
          const added = quantity - taken;
          return left !== undefined && added > 0 && added > left
            ? [`${name} (${Math.max(left, 0)} left)`]
            : [];
        });

  // Format currency helper
  const formatCurrency = (val: number) => {
    return val.toFixed(2);
  };

  const isRoomsOrder = orderType !== "Quick Sales";

  const saveOrder = (tender: Tender | null) =>
    saveTicket(
      db,
      {
        ...details,
        localId: ticketId,
        baseVersion: opened?.order.version ?? null,
        catalogRevision,
        pricing: {
          taxRateBps: pricing.taxRateBps,
          pricesIncludeTax: pricing.pricesIncludeTax,
        },
        discountBps,
        lines,
      },
      tender,
    );

  /** Shows the confirmation only after the sale is stored. */
  const saveThen = async (tender: Tender | null, onSaved: () => void) => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    setSaveError(null);
    try {
      const { order } = await saveOrder(tender);
      setFinished(order);
      playBeep(1100, 0.1);
      onSaved();
    } catch (error) {
      setSaveError(describeSaveError(error));
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const startNextOrder = () => {
    if (onFinished) {
      // The next order is not for the same table, order or customer.
      if (opened || searchParams.has("tableId")) onFinished("/quick-sales");
      else if (paramCustomer) onFinished(`/quick-sales?mode=${paramMode}`);
      else onFinished();
      return;
    }
    setOrderItems([]);
    setOrderNumber((prev) => prev + 1);
  };

  // Handle Order button for Rooms (Dine In / Take Away / Delivery)
  const handlePlaceOrder = () => {
    if (!hasItems) return;
    if (!isDemo) {
      void saveThen(null, () => setOrderPlacedSuccess(true));
      return;
    }
    playBeep(1100, 0.1);
    setOrderPlacedSuccess(true);
  };

  // Quick Pay by Cash (1-click completion for Quick Sales)
  const handleQuickPayCash = () => {
    if (!hasItems) return;
    if (!isDemo) {
      void saveThen({ method: "CASH", tenderedMinor: totals.totalMinor }, () =>
        setQuickPaySuccess(true),
      );
      return;
    }
    playBeep(1100, 0.1);
    setQuickPaySuccess(true);
  };

  // If in payment mode, render PaymentScreen (Screenshot 2)
  if (isPaymentViewOpen) {
    return (
      <PaymentScreen
        orderNumber={orderNumber}
        orderType={orderType}
        customerName={customerName}
        items={orderItems}
        subTotal={subTotal}
        discount={discount}
        tax={tax}
        grandTotal={grandTotal}
        onPay={
          isDemo
            ? undefined
            : (method, tenderedMinor) => saveOrder({ method, tenderedMinor })
        }
        onBack={() => setIsPaymentViewOpen(false)}
        onPaymentComplete={() => {
          setIsPaymentViewOpen(false);
          startNextOrder();
        }}
      />
    );
  }

  const categoriesList: CategoryType[] = ["All", ...menu.categories];

  return (
    <div className="h-dvh w-full bg-page text-ink flex flex-col select-none overflow-hidden">
      {/* Top Header Bar */}
      <header className="h-14 border-b border-line bg-panel flex items-center shrink-0 z-20">
        {/* Left + Center Header Section: HalalBite Brand + Search Input */}
        <div className="flex-1 min-w-0 h-full px-3 lg:px-4 flex items-center justify-between gap-3">
          {/* HalalBite Brand Keyword & Logo */}
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/"
              className="flex items-center gap-2 group cursor-pointer"
              title="Return to Dashboard Hub"
            >
              <div className="w-8 h-8 rounded-md bg-orange-600/20 border border-orange-500/40 text-brand font-black text-xs flex items-center justify-center group-hover:scale-105 transition-transform shadow-sm">
                HB
              </div>
              <span className="hidden lg:inline font-bold text-base sm:text-lg text-ink tracking-tight group-hover:text-orange-400 transition-colors">
                HalalBite
              </span>
            </Link>
            <span className="hidden lg:inline text-zinc-600 font-light">/</span>
            <span className="text-xs text-zinc-400 font-medium hidden lg:inline">
              {orderType}
            </span>
            <TerminalBadge />
            <ConnectionIndicator />
          </div>

          {/* Search bar (together with the header, positioned right before right panel divider) */}
          <div className="relative flex-1 min-w-0 max-w-72 lg:flex-none lg:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              className="w-full h-8 pl-3 pr-8 rounded-[3px] border border-brand-deep bg-panel text-xs text-ink placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#f97316]"
            />
            <Search
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-brand-deep pointer-events-none"
            />
          </div>
        </div>

        {/* Right Ticket Header Section */}
        <div className="w-72 lg:w-96 h-full border-l border-line px-3 lg:px-3.5 flex items-center justify-between gap-2 bg-panel shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-ink tracking-tight leading-tight">
              {orderNumber === "New" ? "New order" : `Order # ${orderNumber}`}
            </h2>
            <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
              <span
                className="truncate max-w-[120px] min-w-0 text-zinc-200 font-medium"
                title={customerName}
              >
                {customerName}
              </span>
              <span className="max-lg:hidden">•</span>
              <span
                className={`max-lg:hidden px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-wide ${
                  orderType === "Delivery"
                    ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                    : orderType === "Take Away"
                      ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                      : orderType === "Dine In"
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                        : "text-zinc-400 bg-zinc-800/80 px-1.5"
                }`}
              >
                {orderType}
              </span>
            </div>
          </div>

          {/* 4 Action buttons matching screenshot */}
          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle className="w-7! h-7! pointer-coarse:w-9! pointer-coarse:h-9! rounded!" />
            <Link
              href="/"
              className="max-lg:hidden w-7 h-7 pointer-coarse:w-9 pointer-coarse:h-9 rounded bg-control hover:bg-control-strong text-zinc-400 hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
              title="Back to Dashboard"
            >
              <ArrowLeft size={14} />
            </Link>
            <button
              type="button"
              onClick={() => {
                setCustomerInput(
                  isDemo
                    ? customerName === "Cash Customer"
                      ? ""
                      : customerName
                    : details.customerName,
                );
                setOrderTypeInput(orderType);
                setIsCustomerModalOpen(true);
              }}
              className="w-7 h-7 pointer-coarse:w-9 pointer-coarse:h-9 rounded bg-control hover:bg-control-strong text-zinc-400 hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
              title="Edit Order Type / Customer"
            >
              <User size={14} />
            </button>
            <button
              type="button"
              onClick={handleClearCart}
              className="w-7 h-7 pointer-coarse:w-9 pointer-coarse:h-9 rounded bg-control hover:bg-control-strong text-zinc-400 hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
              title="Reset Order"
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className="w-7 h-7 pointer-coarse:w-9 pointer-coarse:h-9 rounded bg-control hover:bg-control-strong text-zinc-400 hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
              title="More Options"
            >
              <MoreVertical size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Column Split Content (height fixed, only menu scrolls) */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* In portrait the categories are a strip above the menu */}
        <div className="flex-1 min-w-0 flex flex-col lg:flex-row">
          {/* COLUMN 1: Category Sidebar (Wider & Fixed) */}
          <aside className="lg:w-52 border-b lg:border-b-0 lg:border-r border-line bg-panel p-2.5 flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto shrink-0 lg:h-full">
            {categoriesList.map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  playBeep(700, 0.03);
                  setActiveCategory(cat);
                }}
                className={`shrink-0 lg:w-full py-2.5 px-3.5 rounded-[4px] text-xs font-medium text-left transition-all cursor-pointer lg:truncate ${
                  activeCategory === cat
                    ? "border border-brand-deep text-ink bg-subtle shadow-sm font-semibold"
                    : "border border-line text-zinc-400 hover:text-ink bg-panel hover:bg-card"
                }`}
              >
                {cat}
              </button>
            ))}
          </aside>

          {/* COLUMN 2: Menu Items Grid (The only scrollable section!) */}
          <section className="flex-1 bg-well p-3 lg:p-4 overflow-y-auto min-h-0">
            {filteredItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-zinc-500 space-y-2">
                <Search size={32} />
                <p className="text-xs">
                  No menu items found for &quot;{searchQuery}&quot;
                </p>
              </div>
            ) : activeCategory === "All" ? (
              /* Render all sections grouped by category */
              <div className="space-y-6 pb-6">
                {groupedCategories.map((group) => (
                  <div key={group.category} className="space-y-2.5">
                    <h3 className="text-xs sm:text-sm font-semibold text-zinc-200 border-b border-line pb-1.5">
                      {group.category}
                    </h3>
                    <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 lg:gap-3">
                      {group.items.map((item) => (
                        <MenuItemCard
                          key={item.id}
                          item={item}
                          canOversell={menu.stockPolicy !== "BLOCK"}
                          onAdd={() => handleAddItem(item)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* Render single filtered category */
              <div className="space-y-2.5 pb-6">
                <h3 className="text-xs sm:text-sm font-semibold text-zinc-200">
                  {activeCategory}
                </h3>
                <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 lg:gap-3">
                  {filteredItems.map((item) => (
                    <MenuItemCard
                      key={item.id}
                      item={item}
                      canOversell={menu.stockPolicy !== "BLOCK"}
                      onAdd={() => handleAddItem(item)}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* COLUMN 3: Order Ticket (Fixed Right Panel) */}
        <aside className="w-72 lg:w-96 border-l border-line bg-panel flex flex-col justify-between shrink-0 h-full min-h-0">
          {/* Ticket Items List (Scrollable inside the fixed right panel) */}
          <div className="flex-1 p-3 overflow-y-auto min-h-0 space-y-1.5">
            {orderItems.length === 0 ? (
              <div className="h-48 flex flex-col items-center justify-center text-zinc-500 space-y-1.5 text-center p-4">
                <CreditCard size={24} className="opacity-40" />
                <p className="text-xs">Ticket is empty</p>
                <p className="text-[10px] text-zinc-600">
                  Tap items on the left to add
                </p>
              </div>
            ) : (
              orderItems.map((oi) => (
                <div
                  key={oi.menuItem.id}
                  className="p-2.5 rounded bg-card border border-line flex max-lg:flex-col max-lg:items-stretch max-lg:gap-2 items-center justify-between text-xs group"
                >
                  <div className="flex-1 pr-2 min-w-0">
                    <div className="font-medium text-ink truncate">
                      {oi.menuItem.name}
                    </div>
                    <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                      ₦{oi.menuItem.price.toLocaleString()} × {oi.quantity}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-1 bg-panel border border-line-strong rounded px-1 py-0.5">
                      <button
                        onClick={() => handleUpdateQuantity(oi.menuItem.id, -1)}
                        className="text-zinc-400 hover:text-ink p-0.5 pointer-coarse:p-2.5 cursor-pointer"
                      >
                        <Minus size={12} />
                      </button>
                      <span className="font-bold text-ink px-1 text-[11px] min-w-[16px] text-center">
                        {oi.quantity}
                      </span>
                      <button
                        onClick={() => handleUpdateQuantity(oi.menuItem.id, 1)}
                        className="text-zinc-400 hover:text-ink p-0.5 pointer-coarse:p-2.5 cursor-pointer"
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <span className="font-mono font-bold text-ink text-xs min-w-[55px] text-right">
                      {formatCurrency(oi.menuItem.price * oi.quantity)}
                    </span>

                    <button
                      onClick={() => handleRemoveItem(oi.menuItem.id)}
                      className="text-zinc-600 pointer-coarse:text-zinc-400 hover:text-red-400 p-1 pointer-coarse:p-2.5 transition-colors cursor-pointer"
                      title="Remove"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Ticket Totals & Payment Buttons (Always pinned at the bottom!) */}
          <div className="p-3 border-t border-line bg-panel space-y-3 shrink-0">
            {/* Financial Summary */}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Sub Total</span>
                <span className="font-mono text-ink">
                  {formatCurrency(subTotal)}
                </span>
              </div>
              {(menu.pricing.maxDiscountBps > 0 || discountBps > 0) && (
                <div className="flex items-center justify-between text-zinc-400">
                  <label className="flex items-center gap-1.5">
                    Discount
                    <input
                      type="number"
                      min={0}
                      max={menu.pricing.maxDiscountBps / 100}
                      step={0.5}
                      value={discountBps / 100}
                      onChange={(e) => {
                        const bps = Math.round(Number(e.target.value) * 100);
                        const max = Math.max(
                          menu.pricing.maxDiscountBps,
                          opened?.order.discountBps ?? 0,
                        );
                        setDiscountBps(Math.min(Math.max(bps || 0, 0), max));
                      }}
                      className="w-14 h-6 px-1.5 rounded border border-line-strong bg-card text-ink text-right focus:outline-none focus:border-orange-500"
                    />
                    %
                  </label>
                  <span className="font-mono text-ink">
                    -{formatCurrency(discount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-zinc-400">
                <span>
                  {pricing.pricesIncludeTax ? "Tax (included)" : "Tax"}
                </span>
                <span className="font-mono text-ink">
                  {formatCurrency(tax)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-ink pt-1 border-t border-line">
                <span>Grand Total</span>
                <span className="font-mono text-ink">
                  {formatCurrency(grandTotal)}
                </span>
              </div>
            </div>

            {shortages.length > 0 && (
              <p role="status" className="text-xs text-amber-300">
                Not enough in stock: {shortages.join(", ")}
              </p>
            )}
            {saveError && (
              <p role="alert" className="text-xs text-red-400">
                {saveError}
              </p>
            )}

            {/* Bottom 2 Action Buttons (Always visible; faded and disabled if no items) */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={isRoomsOrder ? handlePlaceOrder : handleQuickPayCash}
                disabled={!hasItems || isSaving}
                className={`py-2.5 px-3 rounded-[3px] border border-[#16a34a] flex flex-col items-center justify-center transition-all ${
                  hasItems
                    ? "bg-success-soft hover:bg-success-soft-strong active:bg-success-soft-strong text-success-deep cursor-pointer shadow-sm opacity-100"
                    : "bg-success-soft/30 text-success-deep/40 cursor-not-allowed opacity-40"
                }`}
                title={
                  hasItems
                    ? isRoomsOrder
                      ? "Place order and send to kitchen"
                      : "Pay exact cash instantly"
                    : "Add items to enable"
                }
              >
                <div className="flex items-center gap-1.5 font-semibold text-xs">
                  {isRoomsOrder ? (
                    <Utensils size={14} />
                  ) : (
                    <Banknote size={14} />
                  )}
                  <span>{isRoomsOrder ? "Order" : "Quick Pay"}</span>
                </div>
                {!isRoomsOrder && (
                  <span className="text-[10px] opacity-75 font-normal">
                    by Cash
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (hasItems) {
                    playBeep(1000, 0.05);
                    setIsPaymentViewOpen(true);
                  }
                }}
                disabled={!hasItems}
                className={`py-2.5 px-3 rounded-[3px] font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${
                  hasItems
                    ? "bg-[#0daa2b] hover:bg-[#0c9827] active:bg-[#0a8221] text-black cursor-pointer shadow-md opacity-100"
                    : "bg-[#0daa2b]/30 text-black/40 cursor-not-allowed opacity-40"
                }`}
                title={
                  hasItems
                    ? "Proceed to tender payment"
                    : "Add items to enable payment"
                }
              >
                <CreditCard size={15} />
                <span>Payment</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Customer Name Modal */}
      {isCustomerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-xl bg-raised border border-zinc-800 p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-ink">
              Order Details & Customer
            </h3>

            {/* Order Mode Selector */}
            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">Order Mode</label>
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                {(
                  ["Quick Sales", "Dine In", "Take Away", "Delivery"] as const
                ).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setOrderTypeInput(mode)}
                    className={`py-1.5 px-1 rounded text-center text-[10px] sm:text-[11px] font-medium transition-colors ${
                      orderTypeInput === mode
                        ? "bg-orange-600 text-white font-bold"
                        : "bg-zinc-800 text-zinc-400 hover:text-ink"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">
                Customer Name / Details
              </label>
              <input
                type="text"
                value={customerInput}
                onChange={(e) => setCustomerInput(e.target.value)}
                placeholder="e.g. Table 4 / Brother Tariq"
                className="w-full h-10 px-3 rounded-lg border border-zinc-700 bg-panel text-sm text-ink placeholder-zinc-500 focus:outline-none focus:border-orange-500"
                autoFocus
              />
            </div>

            <div className="flex justify-end gap-2 text-xs pt-1">
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setCustomOrderType(orderTypeInput);
                  setCustomCustomerName(
                    customerInput.trim() ||
                      (!isDemo
                        ? ""
                        : orderTypeInput === "Take Away"
                          ? "Take Away Customer"
                          : orderTypeInput === "Delivery"
                            ? "Delivery Customer"
                            : "Cash Customer"),
                  );
                  setIsCustomerModalOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-medium cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Pay Confirmation Modal */}
      {quickPaySuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-xl bg-raised border border-zinc-800 p-6 space-y-4 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center">
              <CheckCircle2 size={28} />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-ink">
                Cash Payment Recorded!
              </h3>
              <p className="text-xs text-zinc-400">
                Order #{orderNumber} settled with exact cash (
                {formatCurrency(grandTotal)}).
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => handlePrint("RECEIPT")}
                className="flex-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-ink text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer size={14} /> Print
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickPaySuccess(false);
                  startNextOrder();
                }}
                className="flex-1 py-2 rounded-lg bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold text-xs cursor-pointer"
              >
                Next Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rooms Order Placed Confirmation Modal */}
      {orderPlacedSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-xl bg-raised border border-zinc-800 p-6 space-y-4 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center">
              <CheckCircle2 size={28} />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-ink">
                Order Placed Successfully!
              </h3>
              <p className="text-xs text-zinc-400">
                Order #{orderNumber} for{" "}
                <strong className="text-ink">{customerName}</strong> has been
                saved to{" "}
                <span className="text-orange-400 font-semibold">
                  {orderType}
                </span>
                {isDemo ? " and sent to kitchen." : "."}
              </p>
            </div>
            <div className="bg-inset rounded-lg p-2.5 text-xs text-zinc-400 font-mono flex justify-between border border-zinc-800">
              <span>Total Amount:</span>
              <span className="text-ink font-bold">
                ₦{formatCurrency(grandTotal)}
              </span>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handlePrint("KITCHEN")}
                  className="flex-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-ink text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer size={14} /> Print KOT
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderPlacedSuccess(false);
                    startNextOrder();
                  }}
                  className="flex-1 py-2 rounded-lg bg-control hover:bg-control-active text-zinc-200 text-xs font-medium cursor-pointer"
                >
                  New Order
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOrderPlacedSuccess(false);
                  if (onFinished) onFinished("/sales-room");
                  else router.push("/sales-room");
                }}
                className="w-full py-2 rounded-lg bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
              >
                Return to Rooms &rarr;
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent: Menu Item Card matching user screenshot
function MenuItemCard({
  item,
  canOversell,
  onAdd,
}: {
  item: MenuItem;
  canOversell: boolean;
  onAdd: () => void;
}) {
  const isOutOfStock = item.stock !== undefined && item.stock <= 0;
  const isUnavailable =
    item.isAvailable === false || (isOutOfStock && !canOversell);
  return (
    <div
      onClick={isUnavailable ? undefined : onAdd}
      aria-disabled={isUnavailable}
      className={`relative aspect-square rounded-[3px] overflow-hidden border border-line-strong bg-control transition-all group shadow-sm flex flex-col justify-between p-2 select-none ${
        isUnavailable
          ? "opacity-40 cursor-not-allowed"
          : "hover:border-orange-500/60 active:scale-[0.97] cursor-pointer"
      }`}
      style={
        item.image
          ? {
              backgroundImage: `url(${item.image})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
    >
      {/* Top Right: White Price Pill Badge (matching screenshot) */}
      <div className="flex justify-end w-full z-10">
        <span className="px-1.5 py-0.5 rounded-[2px] bg-white text-black font-mono font-bold text-[10px] sm:text-[11px] shadow">
          {item.price.toFixed(2)}
        </span>
      </div>

      {/* Middle Placeholder if no image (PHOTO COMING SOON - matching screenshot) */}
      {!item.image && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500 pointer-events-none p-2">
          <div className="w-8 h-8 rounded border border-zinc-600/40 bg-zinc-800/40 flex items-center justify-center mb-1">
            <ImageIcon size={18} className="opacity-50" />
          </div>
          <span className="text-[9px] font-bold tracking-wider opacity-60 text-center">
            PHOTO
          </span>
          <span className="text-[7px] tracking-widest opacity-40 text-center">
            COMING SOON
          </span>
        </div>
      )}

      {/* Overlay at bottom for title readability; always dark on a photo */}
      <div
        className={`absolute inset-x-0 bottom-0 pt-6 pb-1.5 px-2 bg-gradient-to-t to-transparent z-10 ${
          item.image
            ? "from-black via-black/80 text-white"
            : "from-tile-fade via-tile-fade/80 text-ink"
        }`}
      >
        <span className="text-[11px] sm:text-xs font-semibold leading-tight line-clamp-2">
          {item.name}
        </span>
        {(item.isAvailable === false || item.stock !== undefined) && (
          <span
            className={`block text-[10px] font-bold ${
              isUnavailable || isOutOfStock
                ? item.image
                  ? "text-[#fcd34d]"
                  : "text-amber-300"
                : item.image
                  ? "text-white/80"
                  : "text-zinc-300"
            }`}
          >
            {item.isAvailable === false
              ? "Unavailable"
              : isOutOfStock
                ? "Out of stock"
                : `${item.stock} left`}
          </span>
        )}
      </div>
    </div>
  );
}
