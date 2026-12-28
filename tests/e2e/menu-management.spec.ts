import { expect, type Page } from "@playwright/test";
import { card, connectTerminal, openManager, openPos, test, unique } from "./pos";

const row = (page: Page, name: string) =>
  page.getByRole("listitem", { name, exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function addCategory(page: Page, name: string) {
  await page.getByLabel("New category").fill(name);
  await button(page, "Add category").click();
}

test("a manager adds, renames, orders and deletes categories", async ({ page, server }) => {
  const [grill, soups, better] = [unique("Grill"), unique("Soups"), unique("Hot Soups")];
  await openPos(page, server);
  await openManager(page, server, "categories");
  await addCategory(page, grill);
  await expect(row(page, grill)).toContainText("0 items");
  await addCategory(page, soups);
  await expect(row(page, soups)).toBeVisible();

  await addCategory(page, ` ${grill.toUpperCase()} `);
  await expect(page.getByRole("alert").filter({ hasText: "already a category" })).toBeVisible();

  await row(page, soups).getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Category name").fill(better);
  await button(page, "Save").click();
  await expect(row(page, better)).toBeVisible();

  const position = (name: string) =>
    page.getByRole("listitem").evaluateAll(
      (rows, wanted) => rows.findIndex((r) => r.getAttribute("aria-label") === wanted),
      name,
    );
  // Other tests may have put a category in between.
  await expect(async () => {
    await button(page, `Move ${better} up`).click();
    await expect.poll(async () => (await position(better)) < (await position(grill)), { timeout: 1500 }).toBe(true);
  }).toPass();

  // The cashier sees the same names, in the same order.
  await page.goto(`${server.url}/quick-sales`);
  const strip = page.locator("aside").first();
  await expect(strip.getByRole("button", { name: better })).toBeVisible();
  const names = await strip.getByRole("button").allTextContents();
  expect(names.indexOf(better)).toBeLessThan(names.indexOf(grill));
  await strip.getByRole("button", { name: better }).click();
  await expect(page.getByText("There is nothing in this category yet.")).toBeVisible();

  await openManager(page, server, "categories");
  for (const name of [better, grill]) {
    await button(page, `Delete ${name}`).click();
    await button(page, "Yes, delete").click();
    await expect(row(page, name)).toBeHidden();
  }
  // A category that is in use stays.
  await expect(button(page, "Delete Drinks")).toBeDisabled();
});

test("a manager adds an item with a photo, and cashiers sell it offline", async ({ page, server, manager }) => {
  const photo = "https://photos.halalbite.test/new-dish.jpg";
  const uploads: { type: string; size: number }[] = [];
  await page.context().route("**/api/v1/upload/menu-image", async (route) => {
    const body = route.request().postDataBuffer()!;
    uploads.push({ type: route.request().headers()["content-type"], size: body.length });
    await route.fulfill({ status: 201, json: { id: "1", url: photo } });
  });
  await page.context().route(photo, (route) =>
    route.fulfill({
      path: "public/icons/icon-192.png",
      headers: { "content-type": "image/png", "access-control-allow-origin": "*" },
    }),
  );
  const [dish, better] = [unique("Photo Dish"), unique("Better Dish")];
  const other = await manager.send("POST", "/categories", { name: unique("Other") });

  await openPos(page, server);
  await openManager(page, server, "menu-items");
  await button(page, "Add item").click();
  await page.getByLabel("Photo", { exact: true }).setInputFiles("public/icons/icon-512.png");
  await expect(page.getByLabel("Photo of the item")).toBeVisible();
  await page.getByLabel("Name").fill(dish);
  await page.getByLabel("Description").fill("With pepper sauce");
  await page.getByLabel("Price").fill("1250.5");
  await page.getByRole("dialog").getByLabel("Category").selectOption("Drinks");
  await button(page, "Save item").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(row(page, dish)).toContainText("With pepper sauce");
  await expect(row(page, dish)).toContainText("Drinks · ₦1,250.50");
  await expect(row(page, dish).locator("[data-photo]")).toHaveAttribute("data-photo", photo);
  expect(uploads).toHaveLength(1);
  expect(uploads[0].type).toContain("multipart/form-data");

  // Changing something else keeps the photo and does not send it again.
  await row(page, dish).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("Description")).toHaveValue("With pepper sauce");
  await page.getByLabel("Name").fill(better);
  await page.getByRole("dialog").getByLabel("Category").selectOption({ value: other.id });
  await button(page, "Save item").click();
  await expect(row(page, better)).toContainText(other.name);
  expect(uploads).toHaveLength(1);

  await expect
    .poll(() => page.evaluate(async (url) => !!(await caches.match(url)), photo))
    .toBe(true);
  await server.goDown();
  await page.goto(`${server.url}/quick-sales`);
  const tile = card(page, better);
  await expect(tile).toContainText("1250.50");
  await expect(tile).toContainText("With pepper sauce");
  await expect(tile).toHaveCSS("background-image", `url("${photo}")`);
  await tile.click();
  await expect(page.getByText("₦1,250.5 × 1")).toBeVisible();

  // The list needs the server, and says so.
  await page.goto(`${server.url}/manager?tab=menu-items`);
  await expect(page.getByText("Needs a connection.")).toBeVisible();
});

test("availability and deleting reach the cashier's screen", async ({ page, server, manager }) => {
  const dish = unique("Fading Dish");
  await manager.addProduct(dish, 100_000);
  await openPos(page, server);
  const cashier = await page.context().newPage();
  await cashier.goto(`${server.url}/quick-sales`);
  await expect(card(cashier, dish)).toBeVisible();

  await openManager(page, server, "menu-items");
  await page.getByLabel("Search menu items").fill(dish.toLowerCase());
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("switch").click();
  await expect(page.getByRole("switch")).toHaveText("Unavailable");
  await expect(card(cashier, dish)).toContainText("Unavailable");

  await button(page, `Delete ${dish}`).click();
  await button(page, "Keep").click();
  await button(page, `Delete ${dish}`).click();
  await button(page, "Yes, delete").click();
  await expect(page.getByText("No menu items match.")).toBeVisible();
  await expect(card(cashier, dish)).toHaveCount(0);
});

test("a photo that cannot be stored is explained, and nothing typed is lost", async ({ page, server }) => {
  // The test server has no photo storage, so this is its real answer.
  const dish = unique("Plain Dish");
  await connectTerminal(page, server);
  await openManager(page, server, "menu-items");
  await button(page, "Add item").click();
  await page.getByLabel("Photo", { exact: true }).setInputFiles("package.json");
  await expect(page.getByText("cannot be opened as a photo")).toBeVisible();
  await page.getByLabel("Photo", { exact: true }).setInputFiles("public/icons/icon-192.png");
  await page.getByLabel("Name").fill(dish);
  await page.getByLabel("Price").fill("500");
  await button(page, "Save item").click();
  await expect(page.getByText("Photo storage is not set up")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue(dish);

  await button(page, "Remove photo").click();
  await button(page, "Save item").click();
  await expect(row(page, dish)).toContainText("₦500.00");
});

test("a menu that cannot be loaded can be tried again", async ({ page, server }) => {
  await connectTerminal(page, server);
  server.breakPath = "/api/v1/products";
  await openManager(page, server, "menu-items");
  await expect(page.getByText("The server cannot be reached.")).toBeVisible();
  await expect(page.getByText("The menu is empty")).toBeHidden();
  server.breakPath = null;
  await button(page, "Try again").click();
  await expect(row(page, "Fried rice")).toBeVisible();
});

test("an empty menu leads to adding categories and items", async ({ page, server }) => {
  await page.context().route(/\/api\/v1\/(categories|products)$/, (route) => route.fulfill({ json: [] }));
  await connectTerminal(page, server);
  await openManager(page, server, "menu-items");
  await button(page, "Go to categories").click();
  await expect(page.getByText("There are no categories yet.")).toBeVisible();
  await expect(button(page, "Sign out")).toBeVisible();
});

test("the home screen opens categories and menu items", async ({ page, server }) => {
  await openPos(page, server);
  for (const [tile, tab] of [["Category", "categories"], ["Menu Items", "menu-items"]]) {
    await page.goto(server.url);
    await page.getByText(tile, { exact: true }).click();
    await page.waitForURL(`**/manager?tab=${tab}`);
    await expect(page.getByText("Manager sign-in")).toBeVisible();
  }
});
