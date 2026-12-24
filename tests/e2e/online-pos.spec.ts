import { expect } from "@playwright/test";
import { openPos, readStored, test, unique } from "./pos";

// Everyday selling with a connection, and with the service worker active.

test("Quick Pay completes a sale and starts the next order", async ({ page, server }) => {
  await openPos(page, server);
  await page.getByText("Fried rice").first().click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect(page.getByText("New order")).toBeVisible();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
});

test("a cash payment shows the change due", async ({ page, server, manager }) => {
  const dish = unique("Change Dish");
  await manager.addProduct(dish, 750_000);
  await openPos(page, server);
  await page.getByText(dish, { exact: true }).click();
  await page.getByRole("button", { name: "Payment" }).click();
  await page.keyboard.type("10000");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Change Due")).toBeVisible();
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText("Payment Successful!")).toBeVisible();
  await expect(page.getByText("2500.00").first()).toBeVisible();
});

test("a table order can be placed from Rooms", async ({ page, server, manager }) => {
  const table = unique("T");
  await manager.send("POST", "/tables", { name: table });
  await openPos(page, server);
  await page.goto(`${server.url}/sales-room`);
  await page.getByText(table, { exact: true }).click();
  await page.waitForURL("**/quick-sales?mode=dine-in&table=*");
  await page.getByText("Fried rice").first().click();
  await page.getByRole("button", { name: "Order", exact: true }).click();
  await expect(page.getByText("Order Placed Successfully!")).toBeVisible();
  await page.getByRole("button", { name: /Return to Rooms/ }).click();
  await page.waitForURL("**/sales-room");
});

test("a kitchen ticket can be completed", async ({ page, server }) => {
  await openPos(page, server);
  await page.getByText("Fried rice").first().click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  const { orders } = await readStored(page);
  await page.goto(`${server.url}/kitchen`);
  const ticket = page.getByRole("group", { name: `Order ${orders[0].number}`, exact: true });
  await ticket.getByRole("button", { name: "Start" }).click();
  await ticket.getByRole("button", { name: "Mark Done" }).click();
  await expect(page.getByText(/marked Ready & Plated!/)).toBeVisible();
});
