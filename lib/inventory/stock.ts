import type { LocalInventoryLevel, PosDatabase } from "@/lib/db/pos-db";

/**
 * How many of each tracked product are left: the server's last figure, less
 * what was sold here and the server does not know yet. Other terminals' unsent
 * sales are missing, so this is an estimate; the server keeps the real count.
 *
 * If the server's answer to a sale got lost, that sale can count twice here
 * until it is sent again a moment later.
 */
export async function readStock(
  db: PosDatabase,
): Promise<Map<string, number>> {
  const levels = await db.inventoryLevels.toArray();
  const stock = new Map(levels.map((l) => [l.productId, l.quantity]));
  if (stock.size === 0) return stock;
  const waiting = await db.inventoryMovements
    .where("syncStatus")
    .equals("PENDING")
    .toArray();
  for (const { productId, quantity } of waiting) {
    const left = stock.get(productId);
    if (left !== undefined) stock.set(productId, left + quantity);
  }
  return stock;
}

/** Stores a level from the server, unless a newer one is already stored. */
export async function storeLevel(
  db: PosDatabase,
  { productId, quantity, revision }: LocalInventoryLevel,
): Promise<void> {
  const stored = await db.inventoryLevels.get(productId);
  if (stored && stored.revision > revision) return;
  await db.inventoryLevels.put({ productId, quantity, revision });
}
