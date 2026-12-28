import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { cutOff, hardToRead, openPart, SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD, test, unique } from "./pos";

// The owner's own phone, which was never connected to a restaurant.
test.use({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const row = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });

async function signIn(page: Page, password = SEED_OWNER_PASSWORD) {
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(password);
  await button(page, "Sign in").tap();
}

/** What the browser keeps, which must be nothing of the restaurant. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("halalbite-pos");
      open.onsuccess = () => resolve(open.result);
    });
    const counts: Record<string, number> = {};
    for (const name of db.objectStoreNames) {
      const request = db.transaction(name).objectStore(name).count();
      counts[name] = await new Promise((resolve) => (request.onsuccess = () => resolve(request.result)));
    }
    db.close();
    return {
      full: Object.keys(counts).filter((name) => counts[name] > 0),
      storage: JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    };
  });

test("the owner invites a manager from a phone that is no terminal", async ({ page, server, manager }) => {
  await page.addInitScript(() => {
    navigator.share = async ({ text }: ShareData = {}) => void (document.title = text ?? "");
  });
  const terminals = async () => (await manager.send("GET", "/devices")).map((d: { id: string }) => d.id);
  await page.goto(`${server.url}/manager?tab=managers`);
  await signIn(page, "not the password");
  await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password." })).toBeVisible();
  await signIn(page);
  const name = unique("Zainab");
  const email = `${randomUUID()}@halalbite.test`;
  await page.getByLabel("New manager's name").fill(name);
  await page.getByLabel("New manager's email").fill(email);
  await button(page, "Add manager").tap();
  const code = await row(page, name).getByTestId("connection-code").innerText();
  await button(page, "Send invitation").tap();
  await expect.poll(() => page.title()).toContain(code);
  expect(await page.title()).toContain(`${server.url}/activate`);
  expect(await page.title()).toContain(email);

  const { full, storage } = await kept(page);
  expect(full).toEqual([]);
  expect(storage).not.toContain(SEED_OWNER_PASSWORD);
  expect((await page.context().cookies()).filter(({ name }) => /device|terminal/i.test(name))).toEqual([]);
  expect(await terminals()).toEqual(expect.not.arrayContaining([name]));
  // It is still no till, and leaving the page ends the sign-in.
  await page.reload();
  await expect(page.getByLabel("Manager email")).toBeVisible();
});

test("every manager tab works on a phone", async ({ page, server, manager }) => {
  const dish = unique("Suya");
  await manager.addProduct(dish, 100_000);
  await page.goto(`${server.url}/manager`);
  await expect(button(page, "Sign in")).toBeInViewport({ ratio: 1 });
  expect(await hardToRead(page)).toEqual([]);
  await signIn(page);
  const tabs = page.getByRole("navigation", { name: "Manager tools" }).getByRole("button");
  await expect(tabs).toHaveCount(12);
  expect(await cutOff(page), "list").toEqual([]);
  expect(await hardToRead(page), "list").toEqual([]);
  for (const name of await tabs.allTextContents()) {
    await openPart(page, name);
    await expect(tabs).toHaveCount(0);
    await expect(page.locator("main section").first()).toBeVisible();
    await expect(page.getByText("Loading...")).toHaveCount(0);
    expect(await cutOff(page), `${name}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name}`).toBeLessThanOrEqual(375);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  }

  // These two used to come from the terminal's own database.
  // The phone's own back button goes to the list and keeps the sign-in.
  await page.goBack();
  await expect(tabs).toHaveCount(12);
  await openPart(page, "Settings");
  await expect(page.getByLabel(/^Restaurant name/)).not.toHaveValue("");
  await button(page, "Save settings").tap();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await openPart(page, "Stock");
  await page.getByLabel("Search products").fill(dish);
  await page.getByRole("button", { name: dish }).tap();
  await page.getByLabel("Quantity").fill("7");
  await button(page, "Save").tap();
  await expect(page.getByRole("button", { name: dish })).toContainText("7");
});

test("a phone that was put away for a while asks for the password again", async ({ page, server }) => {
  await page.goto(`${server.url}/manager`);
  await signIn(page);
  await expect(button(page, "Sign out")).toBeVisible();
  // The clock goes on while the phone is locked, but its timers do not.
  const wake = (minutes: number) =>
    page.evaluate((ms) => {
      const now = Date.now;
      Date.now = () => now() + ms;
      document.dispatchEvent(new Event("visibilitychange"));
      Date.now = now;
    }, minutes * 60_000);
  await wake(5);
  await expect(button(page, "Sign out")).toBeVisible();
  await wake(11);
  await expect(page.getByText("Please sign in again.")).toBeVisible();
  await expect(button(page, "Sign out")).toBeHidden();
});
