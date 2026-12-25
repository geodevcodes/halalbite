import { expect, type Page } from "@playwright/test";
import { connectTerminal, signIn, test, unique } from "./pos";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const newPin = () => String(Math.floor(10_000_000 + Math.random() * 89_999_999));

/** On the home screen, where signing in opens the hub. */
async function signInAtHome(page: Page, pin: string) {
  await expect(page.getByText("Enter PIN")).toBeVisible();
  for (const digit of pin) await button(page, digit).click();
  await button(page, "Login").click();
  await button(page, "Terminal").click();
}

async function fill(page: Page, { name, pin, again = pin, current }: { name?: string; pin?: string; again?: string; current: string }) {
  if (name) await page.getByLabel("Your name", { exact: true }).fill(name);
  if (pin) {
    await page.getByLabel(/^New PIN, 4 to 8/).fill(pin);
    await page.getByLabel("New PIN again").fill(again!);
  }
  await page.getByLabel("PIN you use now").fill(current);
  await button(page, "Save changes").click();
}

test("a cashier changes their own name and PIN under Terminal", async ({ page, server, manager }) => {
  const [name, better] = [unique("Bola"), unique("Bolanle")];
  const [first, second, taken] = [newPin(), newPin(), newPin()];
  await manager.send("POST", "/staff", { name, pin: first, role: "CASHIER" });
  await manager.send("POST", "/staff", { name: unique("Chidi"), pin: taken, role: "CASHIER" });
  await connectTerminal(page, server);

  // Only for someone who is signed in.
  await expect(button(page, "Change")).toBeHidden();
  await page.getByRole("link", { name: "Sign in with your PIN" }).click();
  await signInAtHome(page, first);
  await expect(page.getByText(`Signed in as ${name}`)).toBeVisible();
  await button(page, "Change").click();
  await expect(button(page, "Save changes")).toBeDisabled();

  const alert = (text: string) => page.getByRole("alert").filter({ hasText: text });
  await fill(page, { pin: second, again: first, current: first });
  await expect(alert("not the same")).toBeVisible();
  await fill(page, { pin: second, current: "0000" });
  await expect(alert("The PIN you use now is not right")).toBeVisible();
  // Someone else's PIN does not help, although it is a real one.
  await fill(page, { pin: second, current: taken });
  await expect(alert("The PIN you use now is not right")).toBeVisible();
  await fill(page, { pin: taken, current: first });
  await expect(alert("Choose a different new PIN")).toBeVisible();

  await server.goDown();
  await fill(page, { name: better, pin: second, current: first });
  await expect(alert("The server cannot be reached")).toBeVisible();
  await server.goUp();
  await fill(page, { name: better, pin: second, current: first });
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByText(`Signed in as ${better}`)).toBeVisible();
  const staff = await manager.send("GET", "/staff");
  expect(staff.filter((s: { name: string }) => s.name === better)).toHaveLength(1);

  // The new PIN works offline at once, the old one no longer does.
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
  await expect(page.getByText("Enter PIN")).toBeVisible();
  for (const digit of first) await button(page, digit).click();
  await button(page, "Login").click();
  await expect(page.getByText("Incorrect PIN")).toBeVisible();
  await signIn(page, second);
  await expect(page.getByText("Ticket is empty")).toBeVisible();
});

test("a lost answer leaves the terminal with the PIN the server has", async ({ page, server, manager }) => {
  const [first, second] = [newPin(), newPin()];
  await manager.send("POST", "/staff", { name: unique("Dayo"), pin: first, role: "CASHIER" });
  await connectTerminal(page, server);
  await page.goto(server.url);
  await signInAtHome(page, first);
  await button(page, "Change").click();
  server.loseAnswersFor = "/own-details";
  await fill(page, { pin: second, current: first });
  await expect(page.getByRole("alert").filter({ hasText: "cannot be reached" })).toBeVisible();
  server.loseAnswersFor = null;
  // The change did arrive, so the new PIN is now the one in use.
  await page.getByLabel(/^New PIN, 4 to 8/).fill("");
  await fill(page, { name: unique("Dayo"), current: second });
  await expect(page.getByText("Saved.")).toBeVisible();
});
