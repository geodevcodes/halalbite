import type { LocalPrintJob, PosDatabase } from "@/lib/db/pos-db";
import { buildReceipt, type Receipt } from "./receipt";

type Kind = LocalPrintJob["kind"];

const didPrint = ({ status }: LocalPrintJob) => status !== "FAILED";

/** The paper for an order, or null if the order is not on this terminal. */
export async function readReceipt(
  db: PosDatabase,
  orderId: string,
  kind: Kind,
): Promise<Receipt | null> {
  const [order, terminal, settings] = await Promise.all([
    db.orders.get(orderId),
    db.terminal.get("current"),
    db.settings.get("current"),
  ]);
  if (!order || !terminal || !settings) return null;
  const byOrder = { orderId };
  const items = await db.orderItems.where(byOrder).sortBy("position");
  const payments = await db.payments.where(byOrder).reverse().sortBy("createdAt");
  const jobs = await db.printJobs.where(byOrder).toArray();
  return buildReceipt({
    kind,
    order,
    items,
    payments,
    settings,
    restaurantName: terminal.restaurantName,
    copy: jobs.filter((job) => job.kind === kind && didPrint(job)).length + 1,
  });
}

/** Notes that an order is about to be printed, and returns the paper. */
export function startPrintJob(
  db: PosDatabase,
  orderId: string,
  kind: Kind,
  now = Date.now(),
): Promise<{ jobId: number; receipt: Receipt } | null> {
  const tables = [
    db.orders,
    db.orderItems,
    db.payments,
    db.terminal,
    db.settings,
    db.printJobs,
  ];
  return db.transaction("rw", tables, async () => {
    const receipt = await readReceipt(db, orderId, kind);
    if (!receipt) return null;
    const jobId = await db.printJobs.add({
      orderId,
      orderNumber: receipt.orderNumber,
      kind,
      status: "PRINTING",
      createdAt: now,
      updatedAt: now,
    });
    return { jobId, receipt };
  });
}

export async function setPrintStatus(
  db: PosDatabase,
  jobId: number,
  status: LocalPrintJob["status"],
  now = Date.now(),
): Promise<void> {
  await db.printJobs.update(jobId, { status, updatedAt: now });
}

/** Papers whose last attempt failed or was interrupted, newest first. */
export async function readUnprinted(
  db: PosDatabase,
  now = Date.now(),
): Promise<LocalPrintJob[]> {
  const latest = new Map<string, LocalPrintJob>();
  for (const job of await db.printJobs.toArray()) {
    latest.set(`${job.kind} ${job.orderId}`, job);
  }
  return [...latest.values()]
    .filter(
      ({ status, createdAt }) =>
        status === "FAILED" ||
        // Otherwise the print dialog may simply still be open.
        (status === "PRINTING" && now - createdAt > 60_000),
    )
    .reverse();
}
