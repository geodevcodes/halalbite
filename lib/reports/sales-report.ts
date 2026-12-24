export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;
const TOP_ITEMS = 5;
const RECENT_SALES = 5;

export type ReportMethod = "CASH" | "CARD" | "POS_TERMINAL" | "TRANSFER";

/** An order, whichever terminal it was made on. Amounts are in kobo. */
export interface ReportOrder {
  id: string;
  number: string;
  type: string;
  tableName: string | null;
  customerName: string;
  isPaid: boolean;
  /** How it was paid. Null while it is not. */
  method: ReportMethod | null;
  /** Menu prices, before discount and tax. */
  subtotalMinor: number;
  discountMinor: number;
  /** Added to the prices or part of them, depending on the settings. */
  taxMinor: number;
  totalMinor: number;
  placedAt: number;
  cashierId: string;
  cashierName: string;
  deviceId: string;
  deviceName: string;
  items: {
    productId: string;
    name: string;
    unitPriceMinor: number;
    quantity: number;
  }[];
  /** How long the kitchen worked on it, if known. */
  prepMs: number | null;
}

export interface ReportRange {
  /** The start of the first day. */
  from: number;
  to: number;
  days: number;
}

export interface ReportGroup {
  name: string;
  amountMinor: number;
  orderCount: number;
}

export interface SalesReport {
  /** Menu prices, less discounts, plus any tax that is added on top. */
  salesMinor: number;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  orderCount: number;
  /** The same stretch of time just before, up to the same time of day. */
  previousSalesMinor: number;
  previousOrderCount: number;
  salesByType: { type: string; amountMinor: number; orderCount: number }[];
  methods: { method: ReportMethod; amountMinor: number; orderCount: number }[];
  cashiers: ReportGroup[];
  terminals: ReportGroup[];
  /** Per hour for one day, otherwise per day. Ends now. */
  points: { at: number; amountMinor: number; orderCount: number }[];
  /** Menu prices, before discounts and tax. */
  categories: { name: string; amountMinor: number }[];
  /** Every item sold, the most sold first. Menu prices. */
  items: { name: string; quantity: number; amountMinor: number }[];
  topItems: { name: string; quantity: number; amountMinor: number }[];
  recent: (Pick<
    ReportOrder,
    | "id"
    | "number"
    | "type"
    | "tableName"
    | "customerName"
    | "totalMinor"
    | "placedAt"
  > & { method: ReportMethod })[];
  cashMinor: number;
  electronicMinor: number;
  /** Orders that are not paid, or whose payment nothing has confirmed. */
  waitingMinor: number;
  waitingCount: number;
  averagePrepMs: number | null;
}

/**
 * Works out the dashboard and the sales report. An order counts once it is fully paid, on the day it
 * was made. The server has the same code for all terminals: keep them equal.
 */
export function buildSalesReport({
  range: { from, to, days },
  orders,
  previous,
  categoryOf,
}: {
  range: ReportRange;
  /** Everything placed within the range, paid or not. */
  orders: ReportOrder[];
  previous: { salesMinor: number; orderCount: number };
  /** Product ID to category name. */
  categoryOf: Map<string, string>;
}): SalesReport {
  const paid = orders
    .filter((order) => order.isPaid)
    .sort((a, b) => b.placedAt - a.placedAt);
  const waiting = orders.filter((order) => !order.isPaid);
  const sum = (list: ReportOrder[]) =>
    list.reduce((total, order) => total + order.totalMinor, 0);

  const step = days === 1 ? HOUR_MS : DAY_MS;
  const points = Array.from(
    { length: Math.max(1, Math.ceil((to - from) / step)) },
    (_, index) => ({ at: from + index * step, amountMinor: 0, orderCount: 0 }),
  );
  const categories = new Map<string, number>();
  const products = new Map<
    string,
    { name: string; quantity: number; amountMinor: number }
  >();
  for (const order of paid) {
    const point = points[Math.floor((order.placedAt - from) / step)];
    if (point) {
      point.amountMinor += order.totalMinor;
      point.orderCount++;
    }
    for (const { productId, name, unitPriceMinor, quantity } of order.items) {
      const amountMinor = unitPriceMinor * quantity;
      const category = categoryOf.get(productId) ?? "Other";
      categories.set(category, (categories.get(category) ?? 0) + amountMinor);
      // The newest order comes first, so this is the current name.
      const product = products.get(productId) ?? {
        name,
        quantity: 0,
        amountMinor: 0,
      };
      product.quantity += quantity;
      product.amountMinor += amountMinor;
      products.set(productId, product);
    }
  }
  const byAmount = (a: { amountMinor: number }, b: { amountMinor: number }) =>
    b.amountMinor - a.amountMinor;
  const items = [...products.values()].sort(
    (a, b) => b.quantity - a.quantity || byAmount(a, b),
  );
  const prepTimes = orders.flatMap(({ prepMs }) =>
    prepMs !== null && prepMs >= 0 ? [prepMs] : [],
  );
  const cashMinor = sum(paid.filter((order) => order.method === "CASH"));
  const salesMinor = sum(paid);

  return {
    salesMinor,
    subtotalMinor: paid.reduce((total, o) => total + o.subtotalMinor, 0),
    discountMinor: paid.reduce((total, o) => total + o.discountMinor, 0),
    taxMinor: paid.reduce((total, o) => total + o.taxMinor, 0),
    orderCount: paid.length,
    previousSalesMinor: previous.salesMinor,
    previousOrderCount: previous.orderCount,
    salesByType: group(paid, (o) => [o.type, ""]).map(
      ({ key, amountMinor, orderCount }) => ({
        type: key,
        amountMinor,
        orderCount,
      }),
    ),
    methods: group(paid, ({ method }) => [method ?? "CASH", ""]).map(
      ({ key, amountMinor, orderCount }) => ({
        method: key as ReportMethod,
        amountMinor,
        orderCount,
      }),
    ),
    cashiers: group(paid, (o) => [o.cashierId, o.cashierName]).map(withoutKey),
    terminals: group(paid, (o) => [o.deviceId, o.deviceName]).map(withoutKey),
    points,
    categories: [...categories]
      .map(([name, amountMinor]) => ({ name, amountMinor }))
      .sort(byAmount),
    items,
    topItems: items.slice(0, TOP_ITEMS),
    recent: paid.slice(0, RECENT_SALES).map((order) => ({
      id: order.id,
      number: order.number,
      type: order.type,
      tableName: order.tableName,
      customerName: order.customerName,
      method: order.method ?? "CASH",
      totalMinor: order.totalMinor,
      placedAt: order.placedAt,
    })),
    cashMinor,
    electronicMinor: salesMinor - cashMinor,
    waitingMinor: sum(waiting),
    waitingCount: waiting.length,
    averagePrepMs: prepTimes.length
      ? prepTimes.reduce((total, time) => total + time, 0) / prepTimes.length
      : null,
  };
}

/** Adds up orders that share a key, the largest amount first. */
function group(
  orders: ReportOrder[],
  /** The key, and the name to show for it. */
  by: (order: ReportOrder) => [string, string],
) {
  const groups = new Map<string, ReportGroup & { key: string }>();
  for (const order of orders) {
    const [key, name] = by(order);
    const entry = groups.get(key) ?? {
      key,
      name,
      amountMinor: 0,
      orderCount: 0,
    };
    entry.amountMinor += order.totalMinor;
    entry.orderCount++;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => b.amountMinor - a.amountMinor);
}

const withoutKey = ({ name, amountMinor, orderCount }: ReportGroup) => ({
  name,
  amountMinor,
  orderCount,
});
