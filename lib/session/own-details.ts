import { ApiError, isUnreachable, updateOwnDetails } from "@/lib/catalog/api";
import { syncCatalog } from "@/lib/catalog/sync";
import { db } from "@/lib/db/pos-db";
import { checkOwnPin, readCashier, type PinCheck } from "./session";

export type OwnDetailsFailure =
  | Exclude<PinCheck, { status: "correct" }>
  | {
      status:
        | "signed-out"
        | "offline"
        | "disconnected"
        | "pin-taken"
        | "too-many"
        | "error";
    };

export type OwnDetailsResult = { status: "saved" } | OwnDetailsFailure;

/**
 * Changes the name or PIN of the signed-in cashier. The server decides, because
 * a PIN must differ from everyone else's, so this needs a connection.
 */
export async function changeOwnDetails({
  currentPin,
  name,
  newPin,
}: {
  currentPin: string;
  name: string;
  /** Empty to keep the PIN. */
  newPin: string;
}): Promise<OwnDetailsResult> {
  // The PIN may have been changed on another terminal.
  const synced = await syncCatalog();
  if (synced === "offline") return { status: "offline" };
  if (synced === "revoked") return { status: "disconnected" };

  const cashier = await readCashier(db);
  if (!cashier) return { status: "signed-out" };
  const check = await checkOwnPin(db, cashier.id, currentPin);
  if (check.status !== "correct") return check;

  try {
    await updateOwnDetails(cashier.id, {
      currentPin,
      name,
      pin: newPin || undefined,
    });
  } catch (error) {
    // The change may have been saved although the answer got lost.
    void syncCatalog();
    if (isRateLimit(error)) return { status: "too-many" };
    if (isUnreachable(error)) return { status: "offline" };
    if (error instanceof ApiError) {
      if (error.status === 401) return { status: "disconnected" };
      if (error.status === 403) return { status: "wrong-pin" };
      if (error.status === 409) return { status: "pin-taken" };
    }
    console.error("Changing the details failed:", error);
    return { status: "error" };
  }
  await syncCatalog();
  return { status: "saved" };
}

const isRateLimit = (error: unknown) =>
  error instanceof ApiError && error.status === 429;
