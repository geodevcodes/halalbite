import type {
  LocalDrawer,
  LocalStaffMember,
  LocalTerminal,
  PosDatabase,
} from "@/lib/db/pos-db";

export const findOpenDrawer = (db: PosDatabase, cashierId: string) =>
  db.drawers
    .where("status")
    .equals("OPEN")
    .filter((drawer) => drawer.cashierId === cashierId)
    .first();

/**
 * The drawer a cashier's payment goes into. Nobody has to open one first: a
 * forgotten step must not stop a sale. The cash it started with can be entered
 * later, at the latest when it is counted. The server learns about a drawer
 * from its first payment.
 */
export async function takeDrawer(
  db: PosDatabase,
  terminal: LocalTerminal,
  cashier: LocalStaffMember,
  now: number,
): Promise<LocalDrawer> {
  const existing = await findOpenDrawer(db, cashier.id);
  if (existing) return existing;
  const drawer: LocalDrawer = {
    localId: crypto.randomUUID(),
    restaurantId: terminal.restaurantId,
    deviceId: terminal.deviceId,
    cashierId: cashier.id,
    cashierName: cashier.name,
    status: "OPEN",
    openedAt: now,
    openingMinor: null,
    closed: null,
    version: 0,
    updatedAt: now,
  };
  await db.drawers.add(drawer);
  return drawer;
}
