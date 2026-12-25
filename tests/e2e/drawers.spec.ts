import { randomInt } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import {
  card,
  connectTerminal,
  hardToRead,
  type Manager,
  readStored,
  SEED_OWNER_EMAIL,
  SEED_OWNER_PASSWORD,
  signIn,
  test,
  unique,
} from "./pos";
import { UnreliableServer } from "./unreliable-server";

// Tests share one restaurant, and only one of them may close its day.
test.describe.configure({ mode: "serial" });

const NAIRA = 100;

/** A cashier of this test's own, so that their drawer can be told apart. */
async function addCashier(manager: Manager, name: string) {
  const cashier = { name: unique(name), pin: String(randomInt(100_000, 999_999)) };
  await manager.send("POST", "/staff", { ...cashier, role: "CASHIER" });
  return cashier;
}

async function openTerminal(page: Page, server: UnreliableServer, pin: string, name = "Counter") {
  // Notes what would be printed instead of opening the print dialog.
  await page.addInitScript(() => {
    window.print = () => {
      document.title = document.querySelector(".print-area")?.textContent ?? "nothing";
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await connectTerminal(page, server, name);
  await page.goto(`${server.url}/x-report`);
  await signIn(page, pin);
}

async function sell(page: Page, server: UnreliableServer, dish: string) {
  await page.goto(`${server.url}/quick-sales`);
  await card(page, dish).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await page.getByRole("button", { name: "Next Order" }).click();
  await expect(page.getByText("Ticket is empty")).toBeVisible();
  await page.goto(`${server.url}/x-report`);
}

async function start(page: Page, amount: string) {
  await page.getByLabel("Cash in the drawer at the start").fill(amount);
  await page.getByRole("button", { name: "Save starting cash" }).click();
  await expect(page.getByRole("button", { name: "Save starting cash" })).toBeHidden();
}

async function countCash(page: Page, amount: string, opening?: string) {
  if (opening) await page.getByLabel("Cash in the drawer at the start").fill(opening);
  await page.getByLabel("Cash in the drawer now").fill(amount);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Yes, close the drawer" }).click();
}

const allSent = (page: Page) =>
  expect
    .poll(async () => (await readStored(page)).syncQueue.every((o) => o.status === "SYNCED"), { timeout: 40_000 })
    .toBe(true);

async function managerSignIn(page: Page) {
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

const findDrawer = async (manager: Manager, name: string) =>
  (await manager.send("GET", "/reports/day")).x.drawers.find((d: { cashierName: string }) => d.cashierName === name);

test("a cashier starts, sells and counts without internet, and it arrives once", async ({ page, server, manager }) => {
  const dish = unique("Platter");
  await manager.addProduct(dish, 1_500 * NAIRA);
  const amina = await addCashier(manager, "Amina");
  await openTerminal(page, server, amina.pin);
  await server.goDown();
  await start(page, "5000");
  await sell(page, server, dish);
  await sell(page, server, dish);
  await page.reload();
  const cash = page.getByRole("region", { name: "Cash", exact: true });
  await expect(cash).toContainText("₦5,000.00");
  await expect(cash).toContainText("Should be there₦8,000.00");
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await expect.poll(() => page.title()).toContain("X Report");

  await page.getByRole("button", { name: "Count and close my drawer" }).click();
  // The form does not give the answer away.
  await expect(page.getByText("₦8,000.00")).toBeHidden();
  await page.getByLabel("Cash in the drawer now").fill("78");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("You counted ₦78.00")).toBeVisible();
  await page.getByRole("button", { name: "Count again" }).click();
  await page.getByLabel(/^Note/).fill("Bought ice");
  await countCash(page, "7800");
  const result = page.getByRole("status", { name: "Drawer counted" });
  await expect(result).toContainText("Short ₦200.00");
  await result.getByRole("button", { name: "Print the count" }).click();
  await expect.poll(() => page.title()).toContain("Drawer count");
  expect(await page.title()).toContain("Bought ice");

  await page.reload();
  await expect(page.getByRole("region", { name: "Earlier counts" })).toContainText("Short ₦200.00");
  await expect(page.getByRole("button", { name: "Save starting cash" })).toBeVisible();
  await server.goUp();
  await allSent(page);
  expect(await findDrawer(manager, amina.name)).toMatchObject({
    openingMinor: 5_000 * NAIRA, salesMinor: 3_000 * NAIRA, orderCount: 2,
    countedMinor: 7_800 * NAIRA, differenceMinor: -200 * NAIRA, missingMinor: 0, note: "Bought ice",
  });
});

test("a forgotten start never stops a sale, and is asked for later", async ({ page, server, manager }) => {
  const bola = await addCashier(manager, "Bola");
  await openTerminal(page, server, bola.pin);
  await page.goto(server.url);
  const notice = page.getByRole("region", { name: "Your cash drawer" });
  await expect(notice).toContainText("Enter the cash that is in your drawer");
  await sell(page, server, "Fried rice");
  await expect(page.getByText("You started selling before the starting cash was entered.")).toBeVisible();
  await page.goto(server.url);
  await notice.getByRole("link", { name: "Start my drawer" }).click();
  await start(page, "100");
  await page.goto(server.url);
  await expect(notice).toContainText("Your cash drawer is open since");
  await notice.getByRole("link", { name: "Count my drawer" }).click();
  // Another cashier does not see this drawer.
  await expect(page.getByRole("region", { name: "Your drawer" })).toContainText(bola.name);
  await page.goto(server.url);
  await page.getByRole("button", { name: "Logout" }).click();
  await expect(page.getByText("Enter PIN")).toBeVisible();
  await page.goto(`${server.url}/x-report`);
  await signIn(page);
  await expect(page.getByRole("button", { name: "Save starting cash" })).toBeVisible();
  await expect(page.getByText(bola.name)).toBeHidden();
});

test("the manager closes the day with the drawers of both terminals", async ({ page, server, manager, browser }) => {
  test.setTimeout(90_000);
  const dish = unique("Feast");
  await manager.addProduct(dish, 2_000 * NAIRA);
  const [chidi, dayo] = [await addCashier(manager, "Chidi"), await addCashier(manager, "Dayo")];
  const other = new UnreliableServer();
  await other.goUp();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const bar = await context.newPage();
  await Promise.all([
    openTerminal(page, server, chidi.pin),
    openTerminal(bar, other, dayo.pin, "Bar"),
  ]);
  for (const [terminal, from, counted] of [[page, server, "3000"], [bar, other, "3500"]] as const) {
    await start(terminal, "1000");
    await sell(terminal, from, dish);
    await terminal.getByRole("button", { name: "Count and close my drawer" }).click();
    await countCash(terminal, counted);
    await allSent(terminal);
  }
  // A drawer that is still open, and one whose terminal will not come back.
  const [efe, femi] = [await addCashier(manager, "Efe"), await addCashier(manager, "Femi")];
  for (const { pin } of [efe, femi]) {
    await bar.goto(other.url);
    await bar.getByRole("button", { name: "Logout" }).click();
    await expect(bar.getByText("Enter PIN")).toBeVisible();
    await bar.goto(`${other.url}/x-report`);
    await expect.poll(async () => {
      await bar.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      return bar.evaluate(() => new Promise((resolve) => {
        const open = indexedDB.open("halalbite-pos");
        open.onsuccess = () => {
          const all = open.result.transaction("staff").objectStore("staff").getAll();
          all.onsuccess = () => { open.result.close(); resolve(all.result.map((s: { name: string }) => s.name)); };
        };
      }));
    }, { timeout: 30_000 }).toEqual(expect.arrayContaining([efe.name, femi.name]));
    await signIn(bar, pin);
    await sell(bar, other, dish);
    await allSent(bar);
  }
  await context.close();
  await other.goDown();

  await page.goto(`${server.url}/z-report`);
  await managerSignIn(page);
  const openDrawers = page.getByRole("region", { name: "Drawers that are still open" });
  await expect(openDrawers).toContainText(efe.name);
  const lost = openDrawers.getByRole("listitem", { name: `Drawer of ${femi.name}` });
  await lost.getByRole("button", { name: "Count it here" }).click();
  await countCash(page, "2000", "0");
  await expect(lost).toBeHidden();

  const drawers = page.getByRole("region", { name: "Drawers", exact: true });
  await expect(drawers.getByRole("listitem", { name: `Drawer of ${chidi.name}` })).toContainText("Correct");
  await expect(drawers.getByRole("listitem", { name: `Drawer of ${dayo.name}` })).toContainText("Over ₦500.00");
  await expect(drawers.getByRole("listitem", { name: `Drawer of ${femi.name}` })).toContainText("Correct");
  await expect(drawers).not.toContainText(efe.name);
  expect(await hardToRead(page)).toEqual([]);

  const button = page.getByRole("button", { name: /^Make Z Report \d+$/ });
  const title = (await button.textContent())!.replace("Make ", "");
  await button.click();
  await expect(page.getByText("This cannot be undone.")).toBeVisible();
  await page.getByRole("button", { name: "Yes, close the day" }).click();
  const report = page.getByRole("region", { name: title, exact: true });
  await expect(report).toContainText(chidi.name);
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await expect.poll(() => page.title()).toContain(title);
  expect(await page.title()).toContain(dayo.name);

  // The next day starts without them, and the report can be opened again.
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(openDrawers).toContainText(efe.name);
  await expect(page.getByText(chidi.name)).toBeHidden();
  await page.getByRole("button", { name: `Open ${title}`, exact: true }).click();
  await expect(report).toContainText("Over ₦500.00");
  expect(await findDrawer(manager, chidi.name)).toBeUndefined();

  // The X Report of the whole restaurant has the open one.
  await page.goto(`${server.url}/x-report`);
  await page.getByRole("button", { name: "Whole restaurant" }).click();
  await managerSignIn(page);
  await expect(page.getByRole("listitem", { name: `Drawer of ${efe.name}` })).toContainText("Not counted");
  await expect(page.getByText(chidi.name)).toBeHidden();
  await server.goDown();
  await page.getByTitle("Refresh").click();
  await expect(page.getByRole("alert").filter({ hasText: "cannot be reached" })).toBeVisible();
});
