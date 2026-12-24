/** A category name from the restaurant's menu, or "All". */
export type CategoryType = string;

export interface MenuItem {
  id: string;
  name: string;
  description?: string;
  category: CategoryType;
  price: number;
  image?: string;
  /** Items marked unavailable are shown but cannot be ordered. */
  isAvailable?: boolean;
  /** How many are left. Undefined when the stock is not tracked. */
  stock?: number;
}

/** One line on the ticket. */
export interface OrderItem {
  menuItem: MenuItem;
  quantity: number;
}
