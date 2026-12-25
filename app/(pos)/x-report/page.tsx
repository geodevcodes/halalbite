import { XReportScreen } from "@/components/drawers/XReportScreen";
import { CashierGate } from "@/components/session/CashierGate";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "X Report - HalalBite POS",
  description: "A cashier's cash drawer and sales so far, and counting it.",
};

export default function Page() {
  return <CashierGate><XReportScreen /></CashierGate>;
}
