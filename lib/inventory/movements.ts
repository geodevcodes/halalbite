import type {
  LocalInventoryMovement,
  LocalOrder,
  LocalOrderItem,
} from "@/lib/db/pos-db";

type Item = Pick<LocalOrderItem, "productId" | "quantity">;

/** What saving an order does to the stock, compared with its previous items. */
export function movementsFor(
  order: Pick<LocalOrder, "localId" | "number" | "deviceId">,
  previousItems: Item[],
  items: Item[],
  operationId: string,
  now: number,
): LocalInventoryMovement[] {
  const changes = new Map<string, number>();
  const add = (list: Item[], sign: 1 | -1) => {
    for (const { productId, quantity } of list) {
      changes.set(productId, (changes.get(productId) ?? 0) + sign * quantity);
    }
  };
  add(previousItems, 1);
  add(items, -1);
  return [...changes]
    .filter(([, quantity]) => quantity !== 0)
    .map(([productId, quantity]) => ({
      localId: crypto.randomUUID(),
      productId,
      orderId: order.localId,
      orderNumber: order.number,
      deviceId: order.deviceId,
      operationId,
      quantity,
      syncStatus: "PENDING",
      createdAt: now,
    }));
}
