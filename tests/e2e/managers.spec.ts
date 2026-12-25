import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { connectTerminal, openManager, SEED_OWNER_EMAIL, test, unique } from "./pos";
import { UnreliableServer } from "./unreliable-server";

const row = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const alert = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Manager email").fill(email);
  await page.getByLabel("Password").fill(password);
  await button(page, "Sign in").click();
}

test("the owner adds a manager, who chooses a password, works, and is removed", async ({ page, server, browser }) => {
  const name = unique("Zainab");
  const email = `${randomUUID()}@halalbite.test`;
  const password: string = randomUUID();
  await connectTerminal(page, server);
  await openManager(page, server, "managers");
  await expect(row(page, "Owner").getByRole("button")).toHaveCount(0);
  await expect(row(page, "Owner")).toContainText(SEED_OWNER_EMAIL);
  await page.getByLabel("New manager's name").fill(name);
  await page.getByLabel("New manager's email").fill(email);
  await button(page, "Add manager").click();
  const code = await row(page, name).getByTestId("connection-code").innerText();
  await expect(row(page, name)).toContainText("/activate");

  // The new manager, on a phone that is no terminal.
  const other = new UnreliableServer();
  await other.goUp();
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const theirs = await phone.newPage();
  await theirs.goto(`${other.url}/activate`);
  const fill = async (typedCode: string, repeated = password) => {
    await theirs.getByLabel("Your email").fill(email.toUpperCase());
    await theirs.getByLabel("Code from the owner").fill(typedCode);
    await theirs.getByLabel(/^New password, at least/).fill(password);
    await theirs.getByLabel("New password again").fill(repeated);
    await button(theirs, "Create my account").click();
  };
  await fill(code, "something else");
  await expect(alert(theirs, "not the same")).toBeVisible();
  await fill("ZZZZ-ZZZZ");
  await expect(alert(theirs, "code is wrong")).toBeVisible();
  await fill(code.toLowerCase());
  await expect(theirs.getByText("Your account is ready")).toBeVisible();
  // The password is not left behind in the browser.
  expect(await theirs.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain(password);
  await phone.close();

  // The owner sees it without doing anything.
  await expect(row(page, name)).not.toContainText("Has not chosen a password", { timeout: 15_000 });

  // They connect a device of their own and manage it, but not the managers.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const office = await context.newPage();
  await office.goto(`${other.url}/terminal`);
  await expect(office.getByRole("link", { name: "Set up your account" })).toHaveAttribute("href", "/activate");
  await office.getByLabel("Terminal name").fill(unique("Office"));
  await office.getByLabel("Manager email").fill(email);
  await office.getByLabel("Password").fill(password);
  await button(office, "Connect").click();
  await expect(office.getByText("Menu stored on this terminal")).toBeVisible();
  await office.goto(`${other.url}/manager?tab=managers`);
  await signIn(office, email, password);
  await expect(button(office, "Cashiers")).toBeVisible();
  await expect(button(office, "Managers")).toBeHidden();

  // Removed: signed out with the next thing they do, and locked out.
  await button(page, `Delete ${name}`).click();
  await expect(row(page, name)).toContainText("can no longer sign in");
  await button(page, "Yes, delete").click();
  await expect(row(page, name)).toBeHidden();
  await button(office, "Cashiers").click();
  await expect(office.getByText("Please sign in again.")).toBeVisible();
  await signIn(office, email, password);
  await expect(alert(office, "Incorrect email or password")).toBeVisible();
  await context.close();
  await other.goDown();
});

test("an email can only be added once", async ({ page, server }) => {
  await connectTerminal(page, server);
  await openManager(page, server, "managers");
  const email = `${randomUUID()}@halalbite.test`;
  const add = async (name: string) => {
    await page.getByLabel("New manager's name").fill(name);
    await page.getByLabel("New manager's email").fill(email);
    await button(page, "Add manager").click();
  };
  const name = unique("Musa");
  await add(name);
  await expect(row(page, name)).toBeVisible();
  await add(unique("Musa"));
  await expect(alert(page, "already waiting")).toBeVisible();
  await button(page, `Delete ${name}`).click();
  await button(page, "Yes, delete").click();
  await expect(row(page, name)).toBeHidden();
});
