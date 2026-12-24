import type { PosDatabase } from "@/lib/db/pos-db";
import {
  buildSalesReport,
  DAY_MS,
  type ReportRange,
  type SalesReport,
} from "./sales-report";

/** This terminal's own sales. Works offline. Null if it is not connected. */
export async function readLocalReport(
  db: PosDatabase,
  range: ReportRange,
): Promise<SalesReport | null> {
  const terminal = await db.terminal.get("current");
  if (!terminal) return null;
  const { from, to, days } = range;
  const between = (start: number, end: number) =>
    db.orders.where("createdAt").between(start, end, true, false).toArray();
  const orders = await between(from, to);
  const ids = orders.map((order) => order.localId);
  const items = await db.orderItems.where("orderId").anyOf(ids).toArray();
  const payments = await db.payments
    .where("orderId")
    .anyOf(ids)
    .filter((payment) => payment.status === "CONFIRMED")
    .toArray();
  const itemsByOrder = Map.groupBy(items, (item) => item.orderId);
  const methods = new Map(payments.map((p) => [p.orderId, p.method]));
  const tickets = await db.kitchenTickets.bulkGet(ids);

  const shift = days * DAY_MS;
  const previous = (await between(from - shift, to - shift)).filter(
    (order) => order.status === "PAID",
  );
  const categories = await db.categories.toArray();
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const products = await db.products.toArray();

  return buildSalesReport({
    range,
    orders: orders.map((order, index) => {
      const { startedAt, doneAt } = tickets[index] ?? {};
      return {
        id: order.localId,
        number: order.number,
        type: order.type,
        tableName: order.tableName,
        customerName: order.customerName,
        isPaid: order.status === "PAID",
        method: methods.get(order.localId) ?? null,
        subtotalMinor: order.subtotalMinor,
        discountMinor: order.discountMinor,
        taxMinor: order.taxMinor,
        totalMinor: order.totalMinor,
        cashierId: order.cashierId,
        cashierName: order.cashierName,
        deviceId: order.deviceId,
        deviceName: terminal.deviceName,
        placedAt: order.createdAt,
        items: itemsByOrder.get(order.localId) ?? [],
        prepMs: startedAt && doneAt ? doneAt - startedAt : null,
      };
    }),
    previous: {
      salesMinor: previous.reduce((sum, order) => sum + order.totalMinor, 0),
      orderCount: previous.length,
    },
    categoryOf: new Map(
      products.map((p) => [p.id, names.get(p.categoryId) ?? "Other"]),
    ),
  });
}
