import { request } from "@/lib/catalog/api";
import type { LocalInventoryLevel, LocalOperation } from "@/lib/db/pos-db";

// Longer than usual: the server carries out a whole batch before it answers.
const TIMEOUT_MS = 30_000;

export interface OperationResult {
  operationId: string | null;
  status: "SYNCED" | "REQUIRES_RECONCILIATION" | "REJECTED" | "RETRY";
  serverId: string | null;
  message: string | null;
  issues: { code: string; message: string }[];
  /** Stock after the order was accepted, including that order. */
  inventoryLevels: LocalInventoryLevel[];
}

export type SendOperations = (
  operations: LocalOperation[],
) => Promise<OperationResult[]>;

/**
 * Sends operations to the server. Each has its own ID, by which the server
 * recognises it, so sending one again is always safe.
 */
export const sendOperations: SendOperations = async (operations) => {
  const { results } = await request<{ results: OperationResult[] }>(
    "/sync/operations",
    {
      method: "POST",
      body: JSON.stringify({
        operations: operations.map(
          ({ operationId, orderId, deviceId, type, payload }) => ({
            operationId,
            orderId,
            deviceId,
            type,
            payload,
          }),
        ),
      }),
    },
    TIMEOUT_MS,
  );
  if (!Array.isArray(results)) {
    throw new TypeError("The response did not come from the server");
  }
  return results;
};
