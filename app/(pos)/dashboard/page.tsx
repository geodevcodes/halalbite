import { DashboardAnalyticsScreen } from "@/components/dashboard/DashboardAnalyticsScreen";
import { CashierGate } from "@/components/session/CashierGate";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dashboard Analytics - HalalBite POS",
  description: "Real-time restaurant sales performance, hourly revenue velocity, and business analytics.",
};

export default function DashboardPage() {
  return <CashierGate><DashboardAnalyticsScreen /></CashierGate>;
}
