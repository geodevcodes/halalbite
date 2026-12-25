import { TransactionsScreen } from "@/components/transactions/TransactionsScreen";
import { CashierGate } from "@/components/session/CashierGate";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Transactions - HalalBite POS",
  description: "Every payment with its method, status and order.",
};

export default function Page() {
  return <CashierGate><TransactionsScreen /></CashierGate>;
}
