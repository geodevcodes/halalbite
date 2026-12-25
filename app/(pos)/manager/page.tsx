import type { Metadata } from "next";
import { Suspense } from "react";
import { ManagerScreen } from "@/components/manager/ManagerScreen";

export const metadata: Metadata = {
  title: "Manager - HalalBite POS",
  description: "Check flagged sales, payments, tables and stock, and change the menu.",
};

export default function ManagerPage() {
  return (
    <Suspense fallback={<div className="min-h-screen w-full bg-page flex items-center justify-center text-zinc-500 text-xs">Loading Manager...</div>}>
      <ManagerScreen />
    </Suspense>
  );
}
