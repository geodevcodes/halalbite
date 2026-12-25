import { expect, type Page } from "@playwright/test";
import {
  card,
  connectTerminal,
  openManager,
  openPos,
  readStored,
  signIn,
  syncNow,
  test,
  unique,
} from "./pos";

const row = (page: Page, name: string) =>
  page.getByRole("listitem", { name, exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const table = (page: Page, name: string) =>
  page.locator(".aspect-square").filter({ has: page.getByTitle(name, { exact: true }) });

test("a manager adds many tables, and cashiers use them offline", async ({ page, server }) => {
  const hall = unique("Hall");
  const garden = unique("Garden");
  await openPos(page, server);
  await openManager(page, server, "tables");
  await page.getByLabel("New table").fill(`${hall} 1`);
  await button(page, "Add table").click();
  await expect(row(page, `${hall} 1`)).toContainText("Free");

  await page.getByLabel("Or add several at once:").fill("12");
  await button(page, `Add ${hall} 2 to ${hall} 13`).click();
  await expect(row(page, `${hall} 13`)).toBeVisible();

  // The same name twice would send food to the wrong guests.
  await page.getByLabel("New table").fill(`${hall.toUpperCase()} 1`);
  await button(page, "Add table").click();
  await expect(page.getByRole("alert").filter({ hasText: "already a table called" })).toBeVisible();

  await row(page, `${hall} 2`).getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Table name").fill(garden);
  await button(page, "Save").click();
  const position = (name: string) =>
    page.getByRole("listitem").evaluateAll(
      (rows, wanted) => rows.findIndex((r) => r.getAttribute("aria-label") === wanted),
      name,
    );
  // Other tests may have put a table in between.
  await expect(async () => {
    await button(page, `Move ${garden} up`).click();
    await expect.poll(async () => (await position(garden)) < (await position(`${hall} 1`)), { timeout: 1500 }).toBe(true);
  }).toPass();
  await button(page, `Delete ${hall} 13`).click();
  await button(page, "Yes, delete").click();
  await expect(row(page, `${hall} 13`)).toBeHidden();

  await page.goto(`${server.url}/sales-room`);
  await expect(table(page, garden)).toBeVisible();
  await server.goDown();
  await page.reload();
  await expect(table(page, `${hall} 12`)).toBeVisible();
  await expect(table(page, `${hall} 13`)).toBeHidden();
  await table(page, `${hall} 12`).click();
  await card(page, "Masala chai Tea").click();
  await button(page, "Order").click();
  await expect(page.getByText("Order Placed Successfully!")).toBeVisible();
  expect((await readStored(page)).orders).toMatchObject([{ tableName: `${hall} 12`, status: "OPEN" }]);
  await server.goUp();

  await openManager(page, server, "tables");
  await expect(row(page, `${hall} 12`)).toContainText("Has an unpaid order", { timeout: 20_000 });
  await expect(button(page, `Delete ${hall} 12`)).toBeDisabled();
});

test("a table deleted while a terminal is offline stays there until the guests paid", async ({ page, server, manager }) => {
  const name = unique("Gone");
  const { id } = await manager.send("POST", "/tables", { name });
  await connectTerminal(page, server);
  await page.goto(`${server.url}/sales-room`);
  await signIn(page);
  await server.goDown();
  await table(page, name).click();
  await card(page, "Masala chai Tea").click();
  await button(page, "Order").click();
  await page.getByRole("button", { name: /Return to Rooms/ }).click();
  await manager.send("DELETE", `/tables/${id}`);
  await server.goUp();
  await syncNow(page);

  await expect(table(page, name)).toContainText("#");
  await table(page, name).click();
  await page.getByRole("button", { name: /Open in POS/ }).click();
  await button(page, "Payment").click();
  await button(page, "Confirm Payment").click();
  await expect(page.getByText("Payment Successful!")).toBeVisible();
  await page.goto(`${server.url}/sales-room`);
  await expect(page.locator(".aspect-square").first()).toBeVisible();
  await expect(table(page, name)).toBeHidden();
});
