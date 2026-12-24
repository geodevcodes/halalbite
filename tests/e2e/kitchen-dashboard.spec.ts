import { type Browser, expect, type Page } from "@playwright/test";
import {
  card,
  connectTerminal,
  openPos,
  readStored,
  SEED_OWNER_EMAIL,
  SEED_OWNER_PASSWORD,
  signIn,
  test as base,
  unique,
} from "./pos";
import { UnreliableServer } from "./unreliable-server";

interface Terminal { page: Page; server: UnreliableServer }

const test = base.extend<{ kitchen: Terminal }>({
  kitchen: async ({ browser }: { browser: Browser }, provide) => {
    const server = new UnreliableServer();
    await server.goUp();
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();
    await connectTerminal(page, server, "Kitchen");
    await page.goto(`${server.url}/kitchen`);
    await provide({ page, server });
    await context.close();
    await server.goDown();
  },
});

async function sell(page: Page, name: string, quantity = 1) {
  for (let i = 0; i < quantity; i++) await card(page, name).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect(page.getByText("Cash Payment Recorded!")).toBeVisible();
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
  const { orders } = await readStored(page);
  return orders.toSorted((a, b) => Number(b.number.split("-")[1]) - Number(a.number.split("-")[1]))[0].number;
}

const ticket = (page: Page, number: string) =>
  page.getByRole("group", { name: `Order ${number}`, exact: true });
const tab = (page: Page, name: RegExp) => page.getByRole("button", { name });
const refresh = (page: Page) => page.getByTitle("Refresh tickets from POS").click();

test("an order goes to the kitchen tablet, and both screens follow its progress", async ({ page, server, manager, kitchen }) => {
  const dish = unique("Kebab");
  await manager.addProduct(dish, 200_000);
  await openPos(page, server);
  const number = await sell(page, dish, 2);

  // By itself, without pressing anything.
  const there = ticket(kitchen.page, number);
  await expect(there).toBeVisible({ timeout: 25_000 });
  await expect(there).toContainText(dish);
  await expect(there).not.toContainText("₦");
  await there.getByRole("button", { name: "Start" }).click();
  await expect(there.getByText(/in prep/)).toBeVisible();

  await page.goto(`${server.url}/kitchen`);
  const here = ticket(page, number);
  await expect(here.getByRole("button", { name: "Mark Done" })).toBeVisible({ timeout: 25_000 });
  await here.getByRole("button", { name: "Mark Done" }).click();
  await expect(here).toBeHidden();
  await expect(there).toBeHidden({ timeout: 25_000 });
  await tab(kitchen.page, /^Completed/).click();
  await expect(there).toContainText("Plated");
});

test("the kitchen works offline and its steps arrive afterwards", async ({ page, server, manager, kitchen }) => {
  const dish = unique("Pepper Soup");
  await manager.addProduct(dish, 200_000);
  await openPos(page, server);
  const number = await sell(page, dish);
  const there = ticket(kitchen.page, number);
  await expect(there).toBeVisible({ timeout: 25_000 });

  await kitchen.server.goDown();
  await there.getByRole("button", { name: "Start" }).click();
  await there.getByRole("button", { name: "Mark Done" }).click();
  await expect(there).toBeHidden();
  await kitchen.page.reload();
  await expect(kitchen.page.getByRole("heading", { name: "Kitchen Display" })).toBeVisible();
  await expect(there).toBeHidden();
  await tab(kitchen.page, /^Completed/).click();
  await expect(there).toBeVisible();

  // Sent from another screen too, not only from the kitchen's.
  await kitchen.page.goto(`${kitchen.server.url}/terminal`);
  await kitchen.server.goUp();
  await page.goto(`${server.url}/kitchen`);
  await tab(page, /^Completed/).click();
  await expect(async () => {
    await refresh(page);
    await expect(ticket(page, number)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
});

test("a terminal without internet still sees its own orders in the kitchen", async ({ page, server }) => {
  await openPos(page, server);
  await server.goDown();
  const number = await sell(page, "Fried rice");
  await page.goto(`${server.url}/kitchen`);
  await expect(ticket(page, number)).toBeVisible();
  await refresh(page);
  await expect(page.getByText(/No connection/)).toBeVisible();
  await ticket(page, number).getByRole("button", { name: "Fried rice" }).click();
  await expect(ticket(page, number).getByRole("button", { name: "Fried rice" })).toHaveAttribute("aria-pressed", "true");
});

test("the kitchen order can be printed", async ({ page, server }) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.title = document.querySelector(".print-area")?.textContent ?? "nothing";
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await openPos(page, server);
  const number = await sell(page, "Fried rice");
  await page.goto(`${server.url}/kitchen`);
  await ticket(page, number).getByTitle("Print kitchen order").click();
  await page.getByRole("button", { name: "Print Slip" }).click();
  await expect(page.getByText(/Did the kitchen order .* print/)).toBeVisible();
  const paper = await page.title();
  expect(paper).toContain(`ORDER #${number}`);
  expect(paper).toContain("1 x Fried rice");
});

test("the dashboard shows this terminal's sales, also offline", async ({ page, server, manager }) => {
  const dish = unique("Platter");
  await manager.addProduct(dish, 1_234_500);
  await openPos(page, server);
  await sell(page, dish);
  await server.goDown();
  await sell(page, dish, 2);
  await page.goto(`${server.url}/dashboard`);
  await expect(page.getByText("₦37,035.00").first()).toBeVisible();
  await expect(page.getByText("× 3")).toBeVisible();
  await expect(page.getByText(`${dish} section`)).toBeVisible();
  await page.getByRole("button", { name: "30 days" }).click();
  await expect(page.getByText("₦37,035.00").first()).toBeVisible();
});

test("a manager sees all terminals together", async ({ page, server, manager, kitchen }) => {
  const dish = unique("Banquet");
  await manager.addProduct(dish, 990_000_000);
  await openPos(page, server);
  await sell(page, dish);
  // The tablet in the kitchen sold nothing itself.
  await kitchen.page.goto(`${kitchen.server.url}/dashboard`);
  await signIn(kitchen.page);
  await expect(kitchen.page.getByText("No sales in this time.").first()).toBeVisible();
  await kitchen.page.getByRole("button", { name: "All terminals" }).click();
  await expect(kitchen.page.getByText(dish)).toBeHidden();
  await kitchen.page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await kitchen.page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await kitchen.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(kitchen.page.getByText(`${dish} section`)).toBeVisible();

  // Leaving ends the sign-in.
  await kitchen.page.reload();
  await kitchen.page.getByRole("button", { name: "All terminals" }).click();
  await expect(kitchen.page.getByLabel("Manager email")).toBeVisible();
});
