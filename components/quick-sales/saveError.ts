import { OrderError } from "@/lib/orders/store";

/** Explains to the cashier why a sale was not saved. */
export function describeSaveError(error: unknown): string {
  if (error instanceof OrderError) return error.message;
  console.error("The sale could not be saved:", error);
  return "The sale was not saved. Please try again. If this continues, the device may be out of storage.";
}
