import type { PaymentOutcome } from "@/lib/transactions/transactions";

export const OUTCOMES: Record<
  PaymentOutcome,
  { label: string; className: string }
> = {
  PAID: {
    label: "Paid",
    className: "text-emerald-400 border-emerald-500/40 bg-emerald-500/10",
  },
  WAITING: {
    label: "Not confirmed",
    className: "text-amber-300 border-amber-500/40 bg-amber-500/10",
  },
  FAILED: {
    label: "Failed",
    className: "text-red-400 border-red-500/40 bg-red-500/10",
  },
};

export function OutcomeBadge({ outcome }: { outcome: PaymentOutcome }) {
  const { label, className } = OUTCOMES[outcome];
  return (
    <span
      className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${className}`}
    >
      {label}
    </span>
  );
}
