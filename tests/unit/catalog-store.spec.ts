import "fake-indexeddb/auto";
import { expect, test } from "@playwright/test";
import type { CatalogChanges } from "@/lib/catalog/api";
import { applyCatalogChanges, saveRegistration } from "@/lib/catalog/store";
import { PosDatabase } from "@/lib/db/pos-db";

const device = {
  id: "d1",
  name: "Counter",
  number: 2,
  lastOrderNumber: 0,
  restaurant: { id: "r1", name: "HalalBite" },
};

const product = (id: string, priceMinor: number, revision: number, isDeleted = false) => ({
  id,
  categoryId: "c1",
  name: id,
  priceMinor,
  imageUrl: null,
  isAvailable: true,
  revision,
  isDeleted,
});

const response = (overrides: Partial<CatalogChanges>): CatalogChanges => ({
  device: { id: "d1", name: "Counter", number: 2, lastOrderNumber: 0 },
  restaurant: { id: "r1", name: "HalalBite" },
  since: 0,
  revision: 1,
  isFullSnapshot: false,
  hasMore: false,
  categories: [],
  products: [],
  tables: [],
  settings: null,
  inventoryLevels: [],
  staff: [],
  openTables: [], settledPayments: [], resolvedOperationIds: [],
  ...overrides,
});

let count = 0;
async function newTerminal() {
  const db = new PosDatabase(`test-${count++}`);
  await saveRegistration(db, device);
  await applyCatalogChanges(
    db,
    response({
      isFullSnapshot: true,
      revision: 5,
      products: [product("suya", 300, 4), product("fish", 680, 5)],
      inventoryLevels: [{ productId: "suya", quantity: 30, revision: 5, isDeleted: false }],
    }),
  );
  return db;
}

test("a late response cannot put an old price back", async () => {
  const db = await newTerminal();
  const slow = response({ since: 5, revision: 6, products: [product("suya", 350, 6)] });
  const fast = response({ since: 5, revision: 7, products: [product("suya", 400, 7)] });

  expect(await applyCatalogChanges(db, fast)).toBe(true);
  expect(await applyCatalogChanges(db, slow)).toBe(false);
  expect((await db.products.get("suya"))?.priceMinor).toBe(400);
  expect((await db.terminal.get("current"))?.catalogRevision).toBe(7);
});

test("deleted products are removed and others are kept", async () => {
  const db = await newTerminal();
  await applyCatalogChanges(
    db,
    response({ since: 5, revision: 6, products: [product("suya", 300, 6, true)] }),
  );
  expect((await db.products.toArray()).map((p) => p.id)).toEqual(["fish"]);
});

test("a full snapshot replaces everything, for a restored server", async () => {
  const db = await newTerminal();
  await applyCatalogChanges(
    db,
    response({ since: 5, revision: 2, isFullSnapshot: true, products: [product("rice", 100, 2)] }),
  );
  expect((await db.products.toArray()).map((p) => p.id)).toEqual(["rice"]);
  expect(await db.inventoryLevels.count()).toBe(0);
  expect((await db.terminal.get("current"))?.catalogRevision).toBe(2);
});

test("a failed write leaves the previous catalog untouched", async () => {
  const db = await newTerminal();
  const broken = response({
    since: 5,
    revision: 6,
    isFullSnapshot: true,
    products: [product("rice", 100, 6)],
    // No key: this write fails after the products were already replaced.
    inventoryLevels: [{ quantity: 1, revision: 6 } as never],
  });
  // Dexie returns its own promise type, which expect() does not recognise.
  const attempt = async () => applyCatalogChanges(db, broken);
  await expect(attempt()).rejects.toThrow();
  expect((await db.products.toArray()).map((p) => p.id).sort()).toEqual(["fish", "suya"]);
  expect((await db.terminal.get("current"))?.catalogRevision).toBe(5);
});

test("a catalog that is still arriving does not count as complete", async () => {
  const db = new PosDatabase(`test-${count++}`);
  await saveRegistration(db, device);
  await applyCatalogChanges(db, response({ isFullSnapshot: true, revision: 1, hasMore: true }));
  expect((await db.terminal.get("current"))?.hasFullCatalog).toBe(false);
  await applyCatalogChanges(db, response({ since: 1, revision: 2 }));
  expect((await db.terminal.get("current"))?.hasFullCatalog).toBe(true);
});

test("another restaurant's catalog is never mixed in", async () => {
  const db = await newTerminal();
  const other = { id: "r2", name: "Other" };
  expect(
    await applyCatalogChanges(db, response({ since: 5, revision: 6, restaurant: other })),
  ).toBe(false);

  await saveRegistration(db, { ...device, restaurant: other });
  expect(await db.products.count()).toBe(0);
  expect((await db.terminal.get("current"))?.hasFullCatalog).toBe(false);
});
