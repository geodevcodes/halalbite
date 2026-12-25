import type { Metadata } from "next";
import { ActivateScreen } from "@/components/manager/ActivateScreen";

export const metadata: Metadata = {
  title: "New manager - HalalBite POS",
  description: "Choose a password for a new manager account.",
};

export default function ActivatePage() {
  return <ActivateScreen />;
}
