import type { LocalDrawer, PosDatabase } from "@/lib/db/pos-db";
import { buildDayReport, type DayReport } from "@/lib/reports/day-report";

/** The X Report of drawers on this terminal. Works offline. */
export async function readDrawerReport(
  db: PosDatabase,
  drawers: LocalDrawer[],
  now = Date.now(),
): Promise<DayReport> {
  const terminal = await db.terminal.get("current");
  const all = await db.payments
    .where("drawerId")
    .anyOf(drawers.map((drawer) => drawer.localId))
    .toArray();
  const paid = all.filter((payment) => payment.status === "CONFIRMED");
  const waiting = all.filter(
    ({ status }) => status === "PENDING" || status === "REQUIRES_RECONCILIATION",
  );
  const orders = await db.orders.bulkGet(paid.map((p) => p.orderId));
  return buildDayReport({
    // A counted drawer ends when it was counted.
    to: Math.max(...drawers.map(({ closed }) => closed?.at ?? now)),
    drawers: drawers.map(({ closed, ...drawer }) => ({
      id: drawer.localId,
      cashierName: drawer.cashierName,
      deviceName: terminal?.deviceName ?? "",
      openedAt: drawer.openedAt,
      openingMinor: drawer.openingMinor,
      closedAt: closed?.at ?? null,
      countedMinor: closed?.countedMinor ?? null,
      countedByName: closed?.countedByName ?? null,
      reportedMinor: closed?.expectedMinor ?? null,
      note: closed?.note ?? "",
    })),
    payments: paid.map((payment, index) => ({
      drawerId: payment.drawerId ?? null,
      method: payment.method,
      amountMinor: payment.amountMinor,
      paidAt: payment.createdAt,
      subtotalMinor: orders[index]?.subtotalMinor ?? payment.amountMinor,
      discountMinor: orders[index]?.discountMinor ?? 0,
      taxMinor: orders[index]?.taxMinor ?? 0,
    })),
    waiting: {
      amountMinor: waiting.reduce((sum, p) => sum + p.amountMinor, 0),
      count: waiting.length,
    },
  });
}
