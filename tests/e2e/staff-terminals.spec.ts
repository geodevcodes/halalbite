import { expect, type Page } from "@playwright/test";
import {
  card,
  connectTerminal,
  openManager,
  openPos,
  readStored,
  signIn,
  test,
  unique,
} from "./pos";
import { UnreliableServer } from "./unreliable-server";

const row = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const newPin = () => String(Math.floor(10_000_000 + Math.random() * 89_999_999));

async function fillCashier(page: Page, name: string, pin: string) {
  await page.getByLabel("Cashier name").fill(name);
  await page.getByLabel(/New PIN/).fill(pin);
  await button(page, "Save cashier").click();
}

async function addTerminal(page: Page, name: string) {
  await page.getByLabel("New terminal").fill(name);
  await button(page, "Add terminal").click();
  const code = row(page, name).getByTestId("connection-code");
  await expect(code).toBeVisible();
  return code.innerText();
}

async function typeCode(page: Page, url: string, code: string) {
  await page.goto(`${url}/terminal`);
  await button(page, "Connection code").click();
  await page.getByLabel("Code", { exact: true }).fill(code);
  await button(page, "Connect").click();
}

test("cashiers are added, edited and deleted under Manager only", async ({ page, server }) => {
  await connectTerminal(page, server);
  await expect(button(page, "Add cashier")).toBeHidden();
  await page.getByRole("link", { name: "Manager" }).click();
  await expect(page).toHaveURL(/manager\?tab=cashiers/);

  const [name, better] = [unique("Bola"), unique("Bolanle")];
  const [first, second] = [newPin(), newPin()];
  await openManager(page, server, "cashiers");
  await button(page, "Add cashier").click();
  await fillCashier(page, name, first);
  await expect(row(page, name)).toBeVisible();

  // Two people cannot share a PIN.
  await button(page, "Add cashier").click();
  await fillCashier(page, unique("Chidi"), first);
  await expect(page.getByRole("alert").filter({ hasText: "different PIN" })).toBeVisible();
  await button(page, "Cancel").click();

  // A new name keeps the PIN; a new PIN replaces the old one.
  await button(page, `Edit ${name}`).click();
  await fillCashier(page, better, "");
  await expect(row(page, better)).toBeVisible();
  await page.goto(`${server.url}/quick-sales`);
  await signIn(page, first);
  await expect(page.getByText("Ticket is empty")).toBeVisible();
  await openManager(page, server, "cashiers");
  await button(page, `Edit ${better}`).click();
  await fillCashier(page, better, second);
  await expect(button(page, `Edit ${better}`)).toBeVisible();

  // Offline from here: the terminal already knows the new PIN.
  await server.goDown();
  await page.evaluate(() => new Promise((done) => {
    const open = indexedDB.open("halalbite-pos");
    open.onsuccess = () => {
      const tx = open.result.transaction("session", "readwrite");
      tx.objectStore("session").clear();
      tx.oncomplete = () => { open.result.close(); done(null); };
    };
  }));
  await page.goto(`${server.url}/quick-sales`);
  await signIn(page, second);
  await card(page, "Fried rice").click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect.poll(async () => (await readStored(page)).orders).toMatchObject([{ cashierName: better }]);

  // Deleting signs them out here too.
  await server.goUp();
  await openManager(page, server, "cashiers");
  await button(page, `Delete ${better}`).click();
  await button(page, "Yes, delete").click();
  await expect(row(page, better)).toBeHidden();
  await page.goto(`${server.url}/quick-sales`);
  await expect(page.getByText("Enter PIN")).toBeVisible();
});

test("a new device is connected with a code from Manager, without a password", async ({ page, server, browser }) => {
  await connectTerminal(page, server);
  await openManager(page, server, "terminals");
  const name = unique("Bar");
  const code = await addTerminal(page, name);
  await expect(row(page, name)).toContainText("Waiting to be connected");

  const other = new UnreliableServer();
  await other.goUp();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const bar = await context.newPage();
  await typeCode(bar, other.url, "ZZZZ-ZZZZ");
  await expect(bar.getByText("This code is wrong or no longer works")).toBeVisible();
  await bar.getByLabel("Code", { exact: true }).fill(code.toLowerCase());
  await button(bar, "Connect").click();
  await expect(bar.getByText("Menu stored on this terminal")).toBeVisible();
  await expect(bar.getByTestId("terminal-name")).toHaveText(name);
  await bar.goto(`${other.url}/quick-sales`);
  await signIn(bar);
  await expect(bar.getByText("Ticket is empty")).toBeVisible();

  // The manager sees it without doing anything.
  await expect(row(page, name)).toContainText("Last seen", { timeout: 15_000 });
  await expect(page.getByTestId("connection-code")).toBeHidden();

  // A new name reaches the device.
  const better = unique("Terrace");
  await button(page, `Rename ${name}`).click();
  await page.getByLabel("Terminal name").fill(better);
  await button(page, "Save").click();
  await expect(row(page, better)).toBeVisible();
  await bar.goto(`${other.url}/terminal`);
  await expect(bar.getByTestId("terminal-name")).toHaveText(better);
  await context.close();
  await other.goDown();
});

test("a waiting terminal can get another code or be removed", async ({ page, server }) => {
  await connectTerminal(page, server);
  await openManager(page, server, "terminals");
  const name = unique("Bar");
  const first = await addTerminal(page, name);
  await row(page, name).getByRole("button", { name: "New code" }).click();
  await expect(page.getByTestId("connection-code")).not.toHaveText(first);
  await button(page, `Delete ${name}`).click();
  await button(page, "Yes, delete").click();
  await expect(row(page, name)).toBeHidden();
});

test("a deleted terminal keeps its unsent sales and sends them once it is connected again", async ({ page, server, manager, browser }) => {
  await openPos(page, server);
  await server.goDown();
  await card(page, "Fried rice").click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await expect.poll(async () => (await readStored(page)).orders.length).toBe(1);
  const [{ localId, deviceId }] = (await readStored(page)).orders;
  await manager.send("PATCH", `/devices/${deviceId}`, { name: unique("Stolen") });

  // Another terminal's manager deletes it.
  const other = new UnreliableServer();
  await other.goUp();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const office = await context.newPage();
  await connectTerminal(office, other, "Office");
  await openManager(office, other, "terminals");
  const { name } = (await manager.send("GET", "/devices")).find((d: { id: string }) => d.id === deviceId);
  await button(office, `Delete ${name}`).click();
  await expect(row(office, name)).toContainText("Sales it has not sent stay on it");
  await button(office, "Keep").click();
  await button(office, `Delete ${name}`).click();
  await button(office, "Yes, delete").click();
  await expect(row(office, name)).toBeHidden();
  const code = await addTerminal(office, unique("Back again"));

  await server.goUp();
  await page.goto(`${server.url}/terminal`);
  await expect(page.getByText("Reconnect this terminal")).toBeVisible();
  expect((await readStored(page)).syncQueue.every((o) => o.status !== "SYNCED")).toBe(true);
  await typeCode(page, server.url, code);
  await expect
    .poll(async () => (await readStored(page)).syncQueue.map((o) => o.status), { timeout: 30_000 })
    .toEqual(["SYNCED", "SYNCED"]);
  const sent = await manager.send("GET", `/sync/operations?deviceId=${deviceId}`);
  expect(sent.filter((o: { type: string }) => o.type === "ORDER_SAVED")).toHaveLength(1);
  expect(localId).toBeTruthy();
  await context.close();
  await other.goDown();
});

test("deleting the terminal in use says what happens, and then cuts it off", async ({ page, server }) => {
  const name = unique("Mine");
  await connectTerminal(page, server, name);
  await openManager(page, server, "terminals");
  await expect(row(page, name)).toContainText("This terminal");
  await button(page, `Delete ${name}`).click();
  await expect(row(page, name)).toContainText("You are using this terminal");
  await button(page, "Yes, delete").click();
  await expect(row(page, name)).toBeHidden();
  await page.goto(`${server.url}/terminal`);
  await expect(page.getByText("Reconnect this terminal")).toBeVisible();
});
