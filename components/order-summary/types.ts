export type OrderType = "Quick Sales" | "Dine In" | "Take Away" | "Delivery";
export type OrderStatus = "Running" | "Settled" | "Voided";

export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  notes?: string;
}

export interface OrderSummaryRecord {
  id: string;
  orderNumber: number | string;
  time: string; // e.g. "07, Saturday 05:03 PM"
  rawTimestamp: string;
  orderType: OrderType;
  roomTable: string; // e.g. "Dine In - T 2", "Take Away", "Delivery", "Dine In - T 1"
  customer: string;
  customerPhone?: string;
  customerAddress?: string;
  waiter: string;
  status: OrderStatus;
  netAmount: number; // e.g. 11500.00
  tax: number;
  discount?: number;
  subtotal: number;
  items: OrderItem[];
  /** A method, or a note such as "Card (not confirmed)". */
  paymentMethod: string;
  voidReason?: string;
}

export type OrderSummaryFilterTab = "All" | "Running" | "Settled" | "Voided";
