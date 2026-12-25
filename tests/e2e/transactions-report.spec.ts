import { expect, type Page } from "@playwright/test";
import {
  card,
  connectTerminal,
  openPos,
  readStored,
  SEED_OWNER_EMAIL,
  SEED_OWNER_PASSWORD,
  signIn,
  test,
  unique,
} from "./pos";
import { UnreliableServer } from "./unreliable-server";

async function sell(page: Page, name: string) {
  await card(page, name).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
  const { orders } = await readStored(page);
  return orders.toSorted((a, b) => Number(b.number.split("-")[1]) - Number(a.number.split("-")[1]))[0].number;
}

async function managerSignIn(page: Page) {
  await page.getByRole("button", { name: "All terminals" }).click();
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

const row = (page: Page, number: string) =>
  page.getByRole("row").filter({ has: page.getByRole("button", { name: `Open order ${number}`, exact: true }) });

/** Notes what would be printed instead of opening the print dialog. */
const catchPrint = (page: Page) =>
  page.addInitScript(() => {
    window.print = () => {
      document.title = document.querySelector(".print-area")?.textContent ?? "nothing";
      window.dispatchEvent(new Event("afterprint"));
    };
  });

test("the home screen opens both", async ({ page, server }) => {
  await openPos(page, server);
  for (const name of ["Transactions", "Sales Report"]) {
    await page.goto(server.url);
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
});

test("both work offline, also after a refresh, and a receipt can be printed again", async ({ page, server, manager }) => {
  await catchPrint(page);
  const dish = unique("Platter");
  await manager.addProduct(dish, 1_234_500);
  await openPos(page, server);
  await server.goDown();
  const number = await sell(page, dish);
  await page.goto(`${server.url}/transactions`);
  await page.reload();
  await expect(row(page, number)).toContainText("Paid");
  await expect(row(page, number)).toContainText("Not sent yet");
  await expect(row(page, number)).toContainText("₦12,345.00");

  await row(page, number).click();
  const details = page.getByRole("dialog", { name: `Order ${number}` });
  await expect(details).toContainText(`1 × ${dish}`);
  await details.getByRole("button", { name: "Print receipt" }).click();
  await expect(page.getByText(/Did the receipt .* print/)).toBeVisible();
  expect(await page.title()).toContain(`ORDER #${number}`);
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();

  await page.goto(`${server.url}/sales-report`);
  const items = page.getByRole("region", { name: "Items sold" });
  await expect(items).toContainText(dish);
  await expect(page.getByRole("region", { name: "Payment methods" })).toContainText("Cash");
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await expect.poll(() => page.title()).toContain(`1 x ${dish}`);
  expect(await page.title()).toContain("Sales report");
  await expect(page.getByText(/Did the/)).toBeHidden();

  await page.getByRole("button", { name: "Yesterday" }).click();
  await expect(page.getByText("No sales in this time.")).toBeVisible();

  await server.goUp();
  await page.goto(`${server.url}/transactions`);
  await expect(row(page, number)).not.toContainText("Not sent yet", { timeout: 40_000 });
});

test("a payment that nothing confirmed is never shown as paid or counted", async ({ page, server, manager }) => {
  const dish = unique("Feast");
  await manager.addProduct(dish, 777_700);
  await openPos(page, server);
  await card(page, dish).click();
  await page.getByRole("button", { name: "Payment" }).click();
  await page.getByRole("button", { name: "Other Payment" }).click();
  await page.getByRole("button", { name: "Card", exact: true }).click();
  await page.getByRole("button", { name: "Not received yet" }).click();
  await expect.poll(async () => (await readStored(page)).payments.length).toBe(1);
  const [{ number }] = (await readStored(page)).orders;

  await page.goto(`${server.url}/transactions`);
  await expect(row(page, number)).toContainText("Not confirmed");
  await page.getByRole("button", { name: "Paid", exact: true }).click();
  await expect(page.getByText("No transaction matches your search.")).toBeVisible();
  await page.getByRole("button", { name: "Not confirmed", exact: true }).click();
  await row(page, number).click();
  await expect(page.getByRole("dialog")).toContainText("does not count as a sale");
  await expect(page.getByRole("button", { name: "Print bill" })).toBeVisible();

  await page.goto(`${server.url}/sales-report`);
  await expect(page.getByText(/Not included: 1 order worth/)).toBeVisible();
  await expect(page.getByText("No sales in this time.")).toBeVisible();

  // The transfer arrives, and the cashier confirms it without a manager.
  await page.goto(`${server.url}/transactions`);
  await row(page, number).click();
  await page.getByRole("link", { name: "Open the order" }).click();
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByText(`Order #${number} is paid.`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Print receipt" })).toBeVisible();
  await page.goto(`${server.url}/transactions`);
  await expect(row(page, number)).toContainText("Paid");
  await page.goto(`${server.url}/sales-report`);
  await expect(page.getByText(/Not included/)).toBeHidden();
  await expect.poll(async () => (await manager.send("GET", "/payments/uncertain")).map((p: { orderNumber: string }) => p.orderNumber)).not.toContain(number);
});

for (const method of ["Card", "POS Terminal", "Transfer"]) {
  test(`the cashier confirms a ${method} sale at once, also offline`, async ({ page, server, manager }) => {
    const dish = unique("Platter");
    await manager.addProduct(dish, 555_500);
    await openPos(page, server);
    await server.goDown();
    await card(page, dish).click();
    await page.getByRole("button", { name: "Payment" }).click();
    await page.getByRole("button", { name: "Other Payment" }).click();
    await page.getByRole("button", { name: method, exact: true }).click();
    await page.getByRole("button", { name: "Confirm Payment" }).click();
    await expect(page.getByText("Payment Successful!")).toBeVisible();
    await expect(page.getByRole("button", { name: "Print Receipt" })).toBeVisible();
    const { orders: [order], payments } = await readStored(page);
    expect(order.status).toBe("PAID");
    expect(payments).toMatchObject([{ status: "CONFIRMED" }]);

    await page.goto(`${server.url}/transactions`);
    await row(page, order.number).click();
    await expect(page.getByRole("dialog")).toContainText("Confirmed by");
    await page.goto(`${server.url}/sales-report`);
    await expect(page.getByText("₦5,555.00").first()).toBeVisible();

    await server.goUp();
    await expect.poll(async () => (await readStored(page)).syncQueue.map((o) => o.status), { timeout: 40_000 }).toEqual(["SYNCED", "SYNCED"]);
    const waiting = await manager.send("GET", "/payments/uncertain");
    expect(waiting.map((p: { orderNumber: string }) => p.orderNumber)).not.toContain(order.number);
  });
}

test("a manager sees every terminal, in pages, and can search", async ({ page, server, manager, browser }) => {
  const dish = unique("Banquet");
  await manager.addProduct(dish, 990_000);
  await openPos(page, server);
  const number = await sell(page, dish);

  const other = new UnreliableServer();
  await other.goUp();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const office = await context.newPage();
  await connectTerminal(office, other, "Office");
  await office.goto(`${other.url}/transactions`);
  await signIn(office);
  await expect(office.getByText("No transactions in this time.")).toBeVisible();
  await managerSignIn(office);
  await office.getByLabel("Search transactions").fill(`#${number}`);
  await expect(async () => {
    await office.getByTitle("Refresh").click();
    await expect(row(office, number)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await row(office, number).click();
  const details = office.getByRole("dialog");
  await expect(details).toContainText(dish);
  // This terminal does not have the order.
  await expect(details).toContainText("The receipt can be printed on Counter.");
  await expect(details.getByRole("button", { name: "Print receipt" })).toBeHidden();

  await office.goto(`${other.url}/sales-report`);
  await managerSignIn(office);
  await expect(office.getByRole("region", { name: "Items sold" })).toContainText(dish);
  await expect(office.getByRole("region", { name: "Terminals" })).toContainText("Counter");

  // Without a connection it says so, and this terminal's own part still works.
  await other.goDown();
  await office.getByTitle("Refresh").click();
  await expect(office.getByRole("alert").filter({ hasText: "cannot be reached" })).toBeVisible();
  await office.getByRole("button", { name: "This terminal" }).click();
  await expect(office.getByText("No sales in this time.")).toBeVisible();
  await context.close();
});

test("two dates can be chosen", async ({ page, server }) => {
  await openPos(page, server);
  await sell(page, "Fried rice");
  await page.goto(`${server.url}/sales-report`);
  await page.getByRole("button", { name: "Dates", exact: true }).click();
  await expect(page.getByRole("region", { name: "Items sold" })).toContainText("Fried rice");
  const day = (back: number) => {
    const date = new Date(Date.now() - back * 24 * 60 * 60_000);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  };
  await page.getByLabel("First day").fill(day(60));
  await expect(page.getByText("Choose at most 31 days.")).toBeVisible();
  await page.getByLabel("First day").fill(day(9));
  await page.getByLabel("Last day").fill(day(2));
  await expect(page.getByText("No sales in this time.")).toBeVisible();
  await page.getByRole("button", { name: "Today" }).click();
  await expect(page.getByRole("region", { name: "Items sold" })).toContainText("Fried rice");
});
