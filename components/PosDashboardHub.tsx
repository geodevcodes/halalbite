"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  Refrigerator,
  Receipt,
  Shapes,
  Package,
  Printer,
  Percent,
  PlusCircle,
  Repeat,
  BarChart3,
  MonitorCog,
  ShieldCheck,
  Store,
  Clock,
  X
} from "lucide-react";
import {
  FaCashRegister,
  FaMotorcycle,
  FaArrowRightFromBracket,
  FaArrowRightToBracket,
  FaWhatsapp,
  FaHeadset,
} from "react-icons/fa6";
import { MdTableRestaurant } from "react-icons/md";
import { SupportModal } from "./SupportModal";
import { ConnectionIndicator } from "./sync/ConnectionIndicator";
import { DrawerNotice } from "./drawers/DrawerNotice";
import { UnsentOrders } from "./session/UnsentOrders";
import { ThemeToggle } from "@/components/ThemeToggle";

interface PosDashboardHubProps {
  onLogout: () => void;
  cashierName: string;
  restaurantName: string;
}

interface HubItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  action?: () => void;
}

interface HubSection {
  title: string;
  items: HubItem[];
}

/** Such as "Friday, 25 December 2026". */
const formatDay = (date: Date) =>
  `${date.toLocaleDateString("en-GB", { weekday: "long" })}, ${date.toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "long", year: "numeric" },
  )}`;

export function PosDashboardHub({
  onLogout,
  cashierName,
  restaurantName,
}: PosDashboardHubProps) {
  const router = useRouter();
  const [activeToast, setActiveToast] = useState<string | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [supportModal, setSupportModal] = useState<{ isOpen: boolean; type: "support" | "whatsapp" }>({
    isOpen: false,
    type: "support",
  });

  // Keeps the time current, and the date after midnight.
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(interval);
  }, []);

  const triggerAction = (title: string, customAction?: () => void) => {
    if (customAction) {
      customAction();
      return;
    }
    setActiveToast(title);
    setTimeout(() => {
      setActiveToast((curr) => (curr === title ? null : curr));
    }, 2500);
  };

  const sections: HubSection[] = [
    {
      title: "Quick Access",
      items: [
        {
          id: "quick-sales",
          label: "Quick Sales",
          icon: <FaCashRegister size={26} />,
          action: () => router.push("/quick-sales"),
        },
        {
          id: "rooms",
          label: "Rooms",
          icon: <MdTableRestaurant size={28} />,
          action: () => router.push("/sales-room"),
        },
        {
          id: "dashboard",
          label: "Dashboard",
          icon: <LayoutDashboard size={26} />,
          action: () => router.push("/dashboard"),
        },
      ],
    },
    {
      title: "Management",
      items: [
        {
          id: "order-summary",
          label: "Order Summary",
          icon: <ClipboardList size={26} />,
          action: () => router.push("/order-summary"),
        },
        {
          id: "delivery",
          label: "Delivery",
          icon: <FaMotorcycle size={26} />,
          action: () => router.push("/sales-room?tab=delivery"),
        },
        {
          id: "kitchen",
          label: "Kitchen",
          icon: <Refrigerator size={26} />,
          action: () => router.push("/kitchen"),
        },
        {
          id: "terminal",
          label: "Terminal",
          icon: <MonitorCog size={26} />,
          action: () => router.push("/terminal"),
        },
        {
          id: "manager",
          label: "Manager",
          icon: <ShieldCheck size={26} />,
          action: () => router.push("/manager"),
        },
      ],
    },
    {
      title: "Transaction",
      items: [
        {
          id: "transactions",
          label: "Transactions",
          icon: <Receipt size={26} />,
          action: () => router.push("/transactions"),
        },
      ],
    },
    {
      title: "Reports",
      items: [
        {
          id: "sales-report",
          label: "Sales Report",
          icon: <Repeat size={26} />,
          action: () => router.push("/sales-report"),
        },
        {
          id: "x-report",
          label: "X Report",
          icon: <FaCashRegister size={26} />,
          action: () => router.push("/x-report"),
        },
        {
          id: "z-report",
          label: "Z Report",
          icon: <BarChart3 size={26} />,
          action: () => router.push("/z-report"),
        },
      ],
    },
    {
      title: "Products",
      items: [
        {
          id: "category",
          label: "Category",
          icon: <Shapes size={26} />,
          action: () => router.push("/manager?tab=categories"),
        },
        {
          id: "menu-items",
          label: "Menu Items",
          icon: <Package size={26} />,
          action: () => router.push("/manager?tab=menu-items"),
        },
        {
          id: "printers",
          label: "Printers",
          icon: <Printer size={26} />,
        },
        {
          id: "price-levels",
          label: "Price Levels",
          icon: <PlusCircle size={26} />,
        },
      ],
    },
    {
      title: "Session",
      items: [
        {
          id: "logout",
          label: "Logout",
          icon: <FaArrowRightFromBracket size={26} />,
          action: onLogout,
        },
        {
          id: "exit",
          label: "Exit",
          icon: <FaArrowRightToBracket size={26} />,
          action: onLogout,
        },
      ],
    },

    // {
    //   title: "Masters",
    //   items: [
    //     {
    //       id: "users",
    //       label: "Users",
    //       icon: <User size={26} />,
    //     },
    //     {
    //       id: "room",
    //       label: "Room",
    //       icon: <MapPin size={26} />,
    //       action: () => router.push("/sales-room"),
    //     },
    //     {
    //       id: "table",
    //       label: "Table",
    //       icon: <Calculator size={26} />,
    //       action: () => router.push("/sales-room"),
    //     },
    //     {
    //       id: "floor-plan",
    //       label: "Floor Plan",
    //       icon: <MdOutlineTableBar size={28} />,
    //       action: () => router.push("/sales-room"),
    //     },
    //     {
    //       id: "other-payments",
    //       label: "Other Payments",
    //       icon: <FaMoneyBillWave size={26} />,
    //     },
    //   ],
    // },

    // {
    //   title: "Inventory",
    //   items: [
    //     {
    //       id: "purchase",
    //       label: "Purchase",
    //       icon: <ShoppingCart size={26} />,
    //     },
    //     {
    //       id: "expense",
    //       label: "Expense",
    //       icon: <Scissors size={26} />,
    //     },
    //     {
    //       id: "inventory-report",
    //       label: "Inventory Report",
    //       icon: <FileSpreadsheet size={26} />,
    //     },
    //   ],
    // },
    // {
    //   title: "Configurations",
    //   items: [
    //     {
    //       id: "pull-config",
    //       label: "Pull Config",
    //       icon: <CloudDownload size={26} />,
    //     },
    //     {
    //       id: "settings",
    //       label: "Settings",
    //       icon: <Settings size={26} />,
    //     },
    //   ],
    // },
  ];

  return (
    <div className="min-h-screen w-full bg-page text-ink flex flex-col select-none relative animate-in fade-in duration-200">
      {/* Top Header - Fixed with border-b */}
      <header className="fixed top-0 left-0 right-0 z-30 bg-panel border-b border-line px-6 py-2.5 flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-ink tracking-tight leading-tight">
            {restaurantName}
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            {formatDay(now)}
          </p>
        </div>

        {/* Top Right Buttons */}
        <div className="flex items-center gap-2">
          <ConnectionIndicator align="right" />
          <ThemeToggle className="w-9! h-9!" />
          <button
            onClick={() => router.push("/quick-sales")}
            className="w-9 h-9 rounded-md bg-control hover:bg-control-active text-zinc-400 hover:text-ink flex items-center justify-center transition-colors cursor-pointer shadow-sm"
            title="POS Quick Sales Terminal"
            aria-label="POS Layout"
          >
            <Store size={18} />
          </button>
        </div>
      </header>

      {/* Main Grid Content */}
      <main className="flex-1 px-6 pt-[82px] pb-20 overflow-y-auto space-y-6">
        <DrawerNotice />
        {sections.map((section) => (
          <div key={section.title} className="space-y-2.5">
            <h2 className="text-sm font-normal text-zinc-400">
              {section.title}
            </h2>
            <div className="flex flex-wrap gap-2.5">
              {section.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => triggerAction(item.label, item.action)}
                  className="w-[120px] h-[120px] rounded-lg border border-line-strong bg-panel flex flex-col items-center justify-center gap-1.5 p-2 text-center transition-all hover:border-brand-deep/70 hover:bg-brand-deep/5 active:scale-95 cursor-pointer shadow-sm group"
                >
                  <div className="text-brand-deep group-hover:scale-105 transition-transform">
                    {item.icon}
                  </div>
                  <span className="text-brand-deep text-[11px] sm:text-base font-medium leading-tight text-center line-clamp-2">
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </main>

      {/* Floating Action Buttons in bottom-right corner */}
      <div className="fixed bottom-10 right-6 flex flex-col gap-3 items-center z-40">
        <button
          onClick={() => setSupportModal({ isOpen: true, type: "whatsapp" })}
          className="w-11 h-11 rounded-full border-2 border-[#16a34a] text-success-deep bg-panel/90 hover:bg-[#16a34a]/20 flex items-center justify-center transition-all hover:scale-110 active:scale-95 shadow-xl cursor-pointer"
          title="Chat on WhatsApp"
          aria-label="WhatsApp Support"
        >
          <FaWhatsapp size={20} />
        </button>

        <button
          onClick={() => setSupportModal({ isOpen: true, type: "support" })}
          className="w-11 h-11 rounded-full border-2 border-[#10b981] text-success-deep bg-panel/90 hover:bg-[#10b981]/20 flex items-center justify-center transition-all hover:scale-110 active:scale-95 shadow-xl cursor-pointer"
          title="Helpdesk & Diagnostics"
          aria-label="Helpdesk & Diagnostics"
        >
          <FaHeadset size={18} />
        </button>
      </div>

      {/* Fixed Bottom Status Bar */}
      <footer className="fixed bottom-0 left-0 right-0 h-7 bg-panel border-t border-line px-4 flex items-center justify-between text-xs text-zinc-400 z-30 select-none">
        <div className="flex items-center gap-1.5">
          <span>Cashier :</span>
          <span className="text-ink font-medium">{cashierName}</span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
          <span>
            {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true })}
          </span>
          <span>|</span>
          <UnsentOrders />
        </div>
      </footer>

      {/* Interactive Toast */}
      {activeToast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-raised border border-orange-500/40 text-orange-400 px-4 py-2 rounded-lg shadow-xl flex items-center gap-2 text-xs font-medium animate-in fade-in slide-in-from-top-3">
          <Clock size={14} />
          <span>{activeToast} is not available yet</span>
          <button
            onClick={() => setActiveToast(null)}
            className="ml-2 text-zinc-400 hover:text-ink"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Support / WhatsApp Dialog */}
      <SupportModal
        isOpen={supportModal.isOpen}
        type={supportModal.type}
        onClose={() => setSupportModal({ isOpen: false, type: "support" })}
      />
    </div>
  );
}
