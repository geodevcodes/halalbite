import type { Metadata } from "next";
import { TerminalScreen } from "@/components/terminal/TerminalScreen";

export const metadata: Metadata = {
  title: "Terminal",
  description: "Connect this POS terminal to a restaurant and check its menu.",
};

export default function TerminalPage() {
  return <TerminalScreen />;
}
