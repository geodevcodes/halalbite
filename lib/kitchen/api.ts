import { request } from "@/lib/catalog/api";
import type { LocalKitchenOrder, LocalKitchenTicket } from "@/lib/db/pos-db";

type TicketState = Omit<LocalKitchenTicket, "orderId" | "unsentChangeId">;

export interface KitchenAnswer {
  orders: (LocalKitchenOrder & { ticket: TicketState | null })[];
}

export type SendKitchenChanges = (
  changes: LocalKitchenTicket[],
) => Promise<KitchenAnswer>;

/** Sends steps taken here. Sending the same ones again changes nothing. */
export const sendKitchenChanges: SendKitchenChanges = async (changes) => {
  const answer = await request<KitchenAnswer>("/kitchen/tickets", {
    method: "POST",
    body: JSON.stringify({
      changes: changes.map(
        ({ orderId, version, status, plated, startedAt, doneAt }) => ({
          orderId,
          baseVersion: version,
          status,
          plated,
          startedAt,
          doneAt,
        }),
      ),
    }),
  });
  if (!Array.isArray(answer.orders)) {
    throw new TypeError("The response did not come from the server");
  }
  return answer;
};
