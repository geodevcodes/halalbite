import type { LocalDrawer, PosDatabase } from "@/lib/db/pos-db";
import { enqueue, OrderError, requireCashier } from "@/lib/orders/store";
import { takeDrawer } from "./current";

const drawerTables = (db: PosDatabase) => [
  db.terminal,
  db.session,
  db.staff,
  db.drawers,
  db.payments,
  db.syncQueue,
];

/** Records the cash in the signed-in cashier's drawer before the first sale. */
export function startDrawer(
  db: PosDatabase,
  openingMinor: number,
  now = Date.now(),
): Promise<LocalDrawer> {
  return db.transaction("rw", drawerTables(db), async () => {
    const { terminal, cashier } = await requireCashier(db, now);
    assertAmount(openingMinor);
    const drawer = await takeDrawer(db, terminal, cashier, now);
    return save(db, { ...drawer, openingMinor }, now);
  });
}

/**
 * Closes a drawer with the cash that was counted. The count, and what should
 * have been there, can never be changed afterwards. Cashiers count their own;
 * a manager can count anyone's.
 */
export function closeDrawer(
  db: PosDatabase,
  drawerId: string,
  count: { openingMinor: number; countedMinor: number; note: string },
  now = Date.now(),
): Promise<LocalDrawer> {
  return db.transaction("rw", drawerTables(db), async () => {
    const { cashier } = await requireCashier(db, now);
    const drawer = await db.drawers.get(drawerId);
    if (drawer?.status !== "OPEN") {
      throw new OrderError("This drawer was already counted.");
    }
    if (drawer.cashierId !== cashier.id && cashier.role !== "MANAGER") {
      throw new OrderError("Only a manager can count someone else's drawer.");
    }
    assertAmount(count.openingMinor);
    assertAmount(count.countedMinor);
    // What was entered at the start stays.
    const openingMinor = drawer.openingMinor ?? count.openingMinor;
    const cashSales = await db.payments
      .where("drawerId")
      .equals(drawerId)
      .filter((p) => p.method === "CASH" && p.status === "CONFIRMED")
      .toArray();
    return save(
      db,
      {
        ...drawer,
        status: "CLOSED",
        openingMinor,
        closed: {
          at: now,
          countedMinor: count.countedMinor,
          expectedMinor: cashSales.reduce(
            (sum, payment) => sum + payment.amountMinor,
            openingMinor,
          ),
          countedById: cashier.id,
          countedByName: cashier.name,
          note: count.note.trim().slice(0, 300),
        },
      },
      now,
    );
  });
}

function assertAmount(minor: number) {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new OrderError("Enter an amount of 0 or more.");
  }
}

/** The drawer and the message to the server, together or not at all. */
async function save(db: PosDatabase, drawer: LocalDrawer, now: number) {
  const saved = { ...drawer, version: drawer.version + 1, updatedAt: now };
  await db.drawers.put(saved);
  await enqueue(
    db,
    { orderId: saved.localId, deviceId: saved.deviceId },
    now,
    { type: "DRAWER_SAVED", payload: { drawer: saved } },
  );
  return saved;
}
