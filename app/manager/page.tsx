import type { Metadata } from "next";
import { ManagerScreen } from "@/components/manager/ManagerScreen";

export const metadata: Metadata = {
  title: "Manager - HalalBite POS",
  description: "Check flagged sales, payments, tables and stock.",
};

export default function ManagerPage() {
  return <ManagerScreen />;
}
