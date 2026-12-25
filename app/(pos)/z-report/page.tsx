import { ZReportScreen } from "@/components/drawers/ZReportScreen";
import { CashierGate } from "@/components/session/CashierGate";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Z Report - HalalBite POS",
  description: "Closes the day with the drawers of all cashiers together.",
};

export default function Page() {
  return <CashierGate><ZReportScreen /></CashierGate>;
}
