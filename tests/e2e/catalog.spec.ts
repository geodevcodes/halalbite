import { expect } from "@playwright/test";
import { connectTerminal, openPos, SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD, signIn, syncNow, test, unique } from "./pos";

test("a connected terminal shows, searches and filters its menu offline", async ({ page, server, manager }) => {
  const suya = unique("Offline Suya");
  await manager.addProduct(suya, 312_550);
  await connectTerminal(page, server);
  await server.goDown();

  await page.goto(`${server.url}/quick-sales`);
  await signIn(page);
  await expect(page.getByText("Ticket is empty")).toBeVisible();
  await expect(page.getByText("Demo menu")).toBeHidden();
  await page.getByPlaceholder("Search").fill(suya.toLowerCase());
  await page.getByText(suya, { exact: true }).click();
  await expect(page.getByText("₦3,125.5 × 1")).toBeVisible();
  await page.getByPlaceholder("Search").fill("");
  await page.getByRole("button", { name: "Drinks" }).click();
  await expect(page.getByText("Masala chai Tea")).toBeVisible();
  await expect(page.getByText("Egusi Soup with Goat Meat")).toBeHidden();

  await page.goto(`${server.url}/sales-room`);
  await expect(page.getByText("T 4", { exact: true })).toBeVisible();
});

test("menu changes made while offline arrive without touching the open ticket", async ({ page, server, manager }) => {
  const rice = unique("Reconnect Rice");
  const dish = await manager.addProduct(rice, 200_000);
  const removedRice = unique("Removed Rice");
  const removed = await manager.addProduct(removedRice, 100_000);
  await openPos(page, server);
  await server.goDown();

  const card = (text: string) => page.locator(".aspect-square").filter({ hasText: text });
  await card(rice).click();
  await card(removedRice).click();
  await manager.send("PATCH", `/products/${dish.id}`, { priceMinor: 250_000 });
  await manager.send("DELETE", `/products/${removed.id}`);
  await syncNow(page);
  await expect(card(rice)).toContainText("2000.00");

  await server.goUp();
  await syncNow(page);
  await expect(card(rice)).toContainText("2500.00");
  await expect(card(removedRice)).toHaveCount(0);
  // The customer keeps the price and items the order was started with.
  await expect(page.getByText("₦2,000 × 1")).toBeVisible();
  await expect(page.getByText("₦1,000 × 1")).toBeVisible();
});

test("an unavailable product is shown but cannot be ordered", async ({ page, server, manager }) => {
  const soup = unique("Sold Out Soup");
  await manager.addProduct(soup, 100_000, { isAvailable: false });
  await openPos(page, server);
  const card = page.locator(".aspect-square").filter({ hasText: soup });
  await expect(card).toContainText("Unavailable");
  await card.click();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
});

test("product photos are available offline", async ({ page, server, manager }) => {
  // This host does not exist, so only a stored copy can be shown later.
  const photo = "https://photos.halalbite.test/suya.png";
  await page.context().route(photo, (route) =>
    route.fulfill({
      path: "public/icons/icon-192.png",
      headers: { "content-type": "image/png", "access-control-allow-origin": "*" },
    }),
  );
  const photoSuya = unique("Photo Suya");
  await manager.addProduct(photoSuya, 100_000, { imageUrl: photo });
  await connectTerminal(page, server);
  await expect
    .poll(() => page.evaluate(async (url) => !!(await caches.match(url)), photo))
    .toBe(true);
  await page.context().unroute(photo);
  await server.goDown();
  await page.goto(`${server.url}/quick-sales`);
  const width = await page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image.naturalWidth;
  }, photo);
  expect(width).toBe(192);
});

test("a second window shows menu changes too", async ({ page, server, manager }) => {
  const tea = unique("Two Window Tea");
  const dish = await manager.addProduct(tea, 100_000);
  await connectTerminal(page, server);
  const other = await page.context().newPage();
  await other.goto(`${server.url}/quick-sales`);
  await signIn(other);
  const card = other.locator(".aspect-square").filter({ hasText: tea });
  await expect(card).toContainText("1000.00");
  await manager.send("PATCH", `/products/${dish.id}`, { priceMinor: 120_000 });
  await syncNow(page);
  await expect(card).toContainText("1200.00");
});

test("a terminal that loses the connection while connecting recovers", async ({ page, server }) => {
  await page.goto(`${server.url}/terminal`);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  server.breakPath = "/catalog/changes";
  await page.getByLabel("Terminal name").fill("Counter");
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("Menu not stored yet")).toBeVisible();

  // Nobody can sign in and sell from half a menu.
  await page.goto(`${server.url}/quick-sales`);
  await expect(page.getByText("No cashier has been added yet.")).toBeVisible();

  server.breakPath = null;
  await syncNow(page);
  await expect(page.getByText("No cashier has been added yet.")).toBeHidden();
  await signIn(page);
  await expect(page.getByText("Ticket is empty")).toBeVisible();
});

test("a disconnected terminal says so and keeps its menu", async ({ page, server, manager }) => {
  const tablet = unique("Lost tablet");
  await connectTerminal(page, server, tablet);
  const devices = await manager.send("GET", "/devices");
  const lost = devices.find((d: { name: string }) => d.name === tablet);
  await manager.send("DELETE", `/devices/${lost.id}`);

  await page.goto(`${server.url}/quick-sales`);
  await signIn(page);
  await expect(page.getByText("Reconnect terminal")).toBeVisible();
  await expect(page.getByText("Masala chai Tea")).toBeVisible();
});

test("a wrong password is explained and nothing is stored", async ({ page, server }) => {
  await page.goto(`${server.url}/terminal`);
  await page.getByLabel("Terminal name").fill("Counter");
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  await page.goto(`${server.url}/quick-sales`);
  await expect(page.getByText("Demo menu")).toBeVisible();
});

test("no password or token is left in browser storage", async ({ page, server }) => {
  await connectTerminal(page, server);
  const cookies = await page.context().cookies(`${server.url}/api/v1`);
  const token = cookies.find((c) => c.name === "halalbite_device");
  expect(token?.httpOnly).toBe(true);

  const stored = await page.evaluate(async () => {
    const parts: unknown[] = [{ ...localStorage }, { ...sessionStorage }, document.cookie];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name!);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      for (const store of db.objectStoreNames) {
        parts.push(
          await new Promise((resolve) => {
            const all = db.transaction(store).objectStore(store).getAll();
            all.onsuccess = () => resolve(all.result);
          }),
        );
      }
      db.close();
    }
    return JSON.stringify(parts);
  });
  expect(stored).toContain("Masala chai Tea"); // the check looked at real data
  expect(stored).not.toContain(token!.value);
  expect(stored).not.toContain(SEED_OWNER_PASSWORD);
  expect(stored).not.toContain("eyJ"); // start of any JWT
});
