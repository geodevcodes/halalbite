"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { MenuItem } from "@/components/quick-sales/types";
import { initialMenuItems } from "@/components/quick-sales/menuData";
import { NO_TAX, type Pricing } from "@/lib/orders/totals";
import { readStock } from "@/lib/inventory/stock";
import { db, type LocalSettings, type LocalTable } from "@/lib/db/pos-db";

export interface Menu {
  /** "demo" until this browser is registered as a restaurant's terminal. */
  source: "demo" | "restaurant";
  revision: number;
  categories: string[];
  items: MenuItem[];
  pricing: Pricing & { maxDiscountBps: number };
  /** What to do when more is sold than is in stock. */
  stockPolicy: LocalSettings["negativeStockPolicy"];
}

const DEMO_MENU: Menu = {
  source: "demo",
  revision: 0,
  categories: [
    "Breakfast",
    "Soups",
    "Pasta",
    "Main Course",
    "Burgers",
    "Drinks",
    "BBQ",
  ],
  items: initialMenuItems,
  pricing: { ...NO_TAX, maxDiscountBps: 0 },
  stockPolicy: "ALLOW",
};

const bySortOrder = (
  a: { sortOrder: number; name: string },
  b: { sortOrder: number; name: string },
) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

/**
 * The menu from this terminal's database; no request is made. It updates by
 * itself when a sync stores changes, in any window.
 */
export function useMenu(): Menu | "loading" | "not-downloaded" {
  return (
    useLiveQuery(async () => {
      const terminal = await db.terminal.get("current");
      if (!terminal) return DEMO_MENU;
      const settings = await db.settings.get("current");
      // Without the tax settings, totals would be wrong.
      if (!terminal.hasFullCatalog || !settings) {
        return "not-downloaded" as const;
      }

      const categories = (await db.categories.toArray()).sort(bySortOrder);
      const products = await db.products.toArray();
      const stock = await readStock(db);
      products.sort((a, b) => a.name.localeCompare(b.name));
      return {
        source: "restaurant" as const,
        revision: terminal.catalogRevision,
        categories: categories.map((category) => category.name),
        pricing: settings,
        stockPolicy: settings.negativeStockPolicy,
        items: categories.flatMap((category) =>
          products
            .filter((product) => product.categoryId === category.id)
            .map((product) => ({
              id: product.id,
              name: product.name,
              category: category.name,
              price: product.priceMinor / 100,
              image: product.imageUrl ?? undefined,
              isAvailable: product.isAvailable,
              stock: stock.get(product.id),
            })),
        ),
      };
    }) ?? "loading"
  );
}

/** The restaurant's tables, or "demo" when this browser is not registered. */
export function useRestaurantTables(): LocalTable[] | "loading" | "demo" {
  return (
    useLiveQuery(async () => {
      if (!(await db.terminal.get("current"))) return "demo" as const;
      return (await db.restaurantTables.toArray()).sort(bySortOrder);
    }) ?? "loading"
  );
}

/**
 * Tables with an unpaid order on another terminal, as last reported. Orders
 * that are also on this terminal are left out: its own copy is newer.
 */
export function useOtherTerminalsTables() {
  return useLiveQuery(async () => {
    const openTables = await db.openTables.toArray();
    const own = await db.orders.bulkGet(openTables.map((t) => t.orderId));
    return openTables.filter((_, index) => !own[index]);
  });
}

/** This terminal's registration and how much is stored on it. */
export function useTerminal() {
  return useLiveQuery(async () => ({
    registration: await db.terminal.get("current"),
    productCount: await db.products.count(),
    tableCount: await db.restaurantTables.count(),
    staff: await db.staff.orderBy("id").toArray(),
  }));
}
