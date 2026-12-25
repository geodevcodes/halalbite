import type { LocalStaffMember, PosDatabase } from "@/lib/db/pos-db";
import { derivePinHash } from "./pin";

/** A cashier signs in again after a break this long, and for every shift. */
export const IDLE_LIMIT_MS = 30 * 60 * 1000;
export const SHIFT_LIMIT_MS = 12 * 60 * 60 * 1000;

const FREE_ATTEMPTS = 5;
const FIRST_LOCK_MS = 60 * 1000;
const LONGEST_LOCK_MS = 15 * 60 * 1000;

type PinFailure =
  | { status: "wrong-pin" }
  | { status: "locked"; until: number }
  | { status: "not-connected" };

export type SignInResult = { status: "signed-in" } | PinFailure;
export type PinCheck = { status: "correct" } | PinFailure;

/** Checks a PIN against the staff stored on this terminal. Works offline. */
export async function signInWithPin(
  db: PosDatabase,
  pin: string,
  now = Date.now(),
): Promise<SignInResult> {
  const result = await tryPin(
    db,
    pin,
    () => true,
    (staff) =>
      db.session.put({
        id: "current",
        staffId: staff.id,
        startedAt: now,
        lastActiveAt: now,
      }),
    now,
  );
  return result.status === "correct" ? { status: "signed-in" } : result;
}

/** Asks one person for their PIN again. Wrong ones count as at sign-in. */
export const checkOwnPin = (
  db: PosDatabase,
  staffId: string,
  pin: string,
  now = Date.now(),
): Promise<PinCheck> =>
  tryPin(db, pin, (staff) => staff.id === staffId, async () => {}, now);

async function tryPin(
  db: PosDatabase,
  pin: string,
  isAllowed: (staff: LocalStaffMember) => boolean,
  onCorrect: (staff: LocalStaffMember) => PromiseLike<unknown>,
  now: number,
): Promise<PinCheck> {
  const before = await db.terminal.get("current");
  if (!before) return { status: "not-connected" };
  if (before.pinLockedUntil > now) {
    return { status: "locked", until: before.pinLockedUntil };
  }
  const pinHash = await derivePinHash(pin, before.restaurantId);

  const tables = [db.terminal, db.staff, db.session];
  return db.transaction("rw", tables, async (): Promise<PinCheck> => {
    // Read again: another window may have used up the attempts meanwhile.
    const terminal = await db.terminal.get("current");
    if (!terminal) return { status: "not-connected" };
    if (terminal.pinLockedUntil > now) {
      return { status: "locked", until: terminal.pinLockedUntil };
    }

    const staff = await db.staff.filter((s) => s.pinHash === pinHash).first();
    if (staff && isAllowed(staff)) {
      await onCorrect(staff);
      await db.terminal.update("current", { failedPins: 0, pinLockedUntil: 0 });
      return { status: "correct" };
    }

    const failedPins = terminal.failedPins + 1;
    const extra = failedPins - FREE_ATTEMPTS;
    const until =
      extra < 0
        ? 0
        : now + Math.min(FIRST_LOCK_MS * 2 ** extra, LONGEST_LOCK_MS);
    await db.terminal.update("current", { failedPins, pinLockedUntil: until });
    return until > 0 ? { status: "locked", until } : { status: "wrong-pin" };
  });
}

/** The signed-in cashier, or null if nobody is or the session has ended. */
export async function readCashier(
  db: PosDatabase,
  now = Date.now(),
): Promise<LocalStaffMember | null> {
  const session = await db.session.get("current");
  if (
    !session ||
    now - session.startedAt > SHIFT_LIMIT_MS ||
    now - session.lastActiveAt > IDLE_LIMIT_MS
  ) {
    return null;
  }
  // Someone who was removed is signed out by the next menu update.
  return (await db.staff.get(session.staffId)) ?? null;
}

/** Records activity, so that the session does not end during use. */
export function keepSessionActive(db: PosDatabase, now = Date.now()) {
  return db.transaction("rw", [db.session, db.staff], async () => {
    if (await readCashier(db, now)) {
      await db.session.update("current", { lastActiveAt: now });
    }
  });
}

export const signOut = (db: PosDatabase) => db.session.delete("current");
