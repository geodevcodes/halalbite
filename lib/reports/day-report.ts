import type { ReportMethod } from "./sales-report";

/** A cashier's cash drawer, from its first sale until it was counted. */
export interface ReportDrawer {
  id: string;
  cashierName: string;
  deviceName: string;
  openedAt: number;
  /** Null when nobody entered the cash that was in it at the start. */
  openingMinor: number | null;
  /** Null while the drawer is open. */
  closedAt: number | null;
  countedMinor: number | null;
  countedByName: string | null;
  /** What the terminal said should be in it when it was counted. */
  reportedMinor: number | null;
  note: string;
}

/** A payment that was confirmed. Amounts are in kobo. */
export interface ReportPayment {
  drawerId: string | null;
  method: ReportMethod;
  amountMinor: number;
  paidAt: number;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
}

export interface DrawerLine extends ReportDrawer {
  salesMinor: number;
  orderCount: number;
  cashSalesMinor: number;
  /** The cash that should be in it: the start and the cash sales. */
  expectedMinor: number;
  /** Below zero when cash is missing. Null while the drawer is open. */
  differenceMinor: number | null;
  /** Cash sales the terminal counted and this report does not have. */
  missingMinor: number;
}

export interface DayReport {
  from: number;
  to: number;
  salesMinor: number;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  orderCount: number;
  methods: { method: ReportMethod; amountMinor: number; orderCount: number }[];
  drawers: DrawerLine[];
  /** All drawers together. */
  openingMinor: number;
  cashSalesMinor: number;
  expectedMinor: number;
  /** Of the drawers that were counted. */
  countedMinor: number;
  differenceMinor: number;
  countedDrawers: number;
  /** Part of the sales, but of no drawer in this report. */
  otherMinor: number;
  otherCashMinor: number;
  otherCount: number;
  /** Payments that nothing has confirmed. Not part of the sales. */
  waitingMinor: number;
  waitingCount: number;
}

/**
 * Works out the X and Z Report: every drawer by itself, and all together. The
 * server has the same code for all terminals: keep them equal.
 */
export function buildDayReport({
  drawers,
  payments,
  waiting,
  to,
}: {
  drawers: ReportDrawer[];
  /** Of these drawers, and those that belong to none of them. */
  payments: ReportPayment[];
  waiting: { amountMinor: number; count: number };
  to: number;
}): DayReport {
  const byDrawer = new Map(drawers.map((d) => [d.id, [] as ReportPayment[]]));
  const other: ReportPayment[] = [];
  for (const payment of payments) {
    (byDrawer.get(payment.drawerId ?? "") ?? other).push(payment);
  }

  const lines = drawers
    .map((drawer): DrawerLine => {
      const own = byDrawer.get(drawer.id) ?? [];
      const cashSalesMinor = sum(own.filter(isCash));
      const expectedMinor = (drawer.openingMinor ?? 0) + cashSalesMinor;
      return {
        ...drawer,
        salesMinor: sum(own),
        orderCount: own.length,
        cashSalesMinor,
        expectedMinor,
        differenceMinor:
          drawer.countedMinor === null
            ? null
            : drawer.countedMinor - expectedMinor,
        missingMinor:
          drawer.reportedMinor === null
            ? 0
            : Math.max(0, drawer.reportedMinor - expectedMinor),
      };
    })
    .sort((a, b) => a.openedAt - b.openedAt);
  const total = (pick: (line: DrawerLine) => number | null) =>
    lines.reduce((all, line) => all + (pick(line) ?? 0), 0);

  const methods = new Map<ReportMethod, DayReport["methods"][number]>();
  for (const { method, amountMinor } of payments) {
    const entry = methods.get(method) ?? {
      method,
      amountMinor: 0,
      orderCount: 0,
    };
    entry.amountMinor += amountMinor;
    entry.orderCount++;
    methods.set(method, entry);
  }

  return {
    from: Math.min(
      to,
      ...drawers.map((drawer) => drawer.openedAt),
      ...payments.map((payment) => payment.paidAt),
    ),
    to,
    salesMinor: sum(payments),
    subtotalMinor: payments.reduce((all, p) => all + p.subtotalMinor, 0),
    discountMinor: payments.reduce((all, p) => all + p.discountMinor, 0),
    taxMinor: payments.reduce((all, p) => all + p.taxMinor, 0),
    orderCount: payments.length,
    methods: [...methods.values()].sort(
      (a, b) => b.amountMinor - a.amountMinor,
    ),
    drawers: lines,
    openingMinor: total((line) => line.openingMinor),
    cashSalesMinor: total((line) => line.cashSalesMinor),
    expectedMinor: total((line) => line.expectedMinor),
    countedMinor: total((line) => line.countedMinor),
    differenceMinor: total((line) => line.differenceMinor),
    countedDrawers: lines.filter((line) => line.countedMinor !== null).length,
    otherMinor: sum(other),
    otherCashMinor: sum(other.filter(isCash)),
    otherCount: other.length,
    waitingMinor: waiting.amountMinor,
    waitingCount: waiting.count,
  };
}

const isCash = (payment: ReportPayment) => payment.method === "CASH";

const sum = (payments: ReportPayment[]) =>
  payments.reduce((total, payment) => total + payment.amountMinor, 0);
