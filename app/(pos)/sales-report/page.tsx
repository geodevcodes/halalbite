import { SalesReportScreen } from "@/components/reports/SalesReportScreen";
import { CashierGate } from "@/components/session/CashierGate";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sales Report - HalalBite POS",
  description: "Sales by day, item, cashier, payment method and order type.",
};

export default function Page() {
  return <CashierGate><SalesReportScreen /></CashierGate>;
}
