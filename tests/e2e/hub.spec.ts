import { expect } from "@playwright/test";
import { connectTerminal, signInAtHome, test, unique } from "./pos";

test("the hub shows today's date, also after midnight", async ({ page, server }) => {
  await connectTerminal(page, server);
  await page.clock.setFixedTime(new Date(2027, 0, 3, 23, 55));
  await page.goto(server.url);
  await signInAtHome(page);
  await expect(page.getByText("Sunday, 3 January 2027", { exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date(2027, 0, 4, 0, 5));
  await expect(page.getByText("Monday, 4 January 2027", { exact: true })).toBeVisible({ timeout: 15_000 });
});

test("everyone can see which terminal this is, and a new name arrives", async ({ page, server, manager }) => {
  const [first, second] = [unique("Bar"), unique("Terrace")];
  await connectTerminal(page, server, first);
  await page.goto(server.url);
  const name = page.getByTestId("terminal-name").first();
  await expect(name).toHaveText(first); // before anyone signs in
  await signInAtHome(page);
  await expect(name).toHaveText(first);
  await page.getByRole("button", { name: "Helpdesk & Diagnostics" }).click();
  await expect(page.getByRole("definition").filter({ hasText: first })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();

  const devices = await manager.send("GET", "/devices");
  const { id } = devices.find((d: { name: string }) => d.name === first);
  await manager.send("PATCH", `/devices/${id}`, { name: second });
  await page.goto(`${server.url}/quick-sales`);
  await expect(name).toHaveText(second);
});

test("a device that is not connected shows no invented data", async ({ page, server }) => {
  for (const path of ["/", "/sales-room", "/order-summary", "/quick-sales"]) {
    await page.goto(server.url + path);
    await expect(page.getByText("Connect this terminal to your restaurant")).toBeVisible();
    // The PIN of the old demo mode opens nothing.
    await page.keyboard.type("123");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "Connect terminal" })).toBeVisible();
    await expect(page.getByText("Quick Access")).toBeHidden();
  }
  await page.getByRole("link", { name: "Connect terminal" }).click();
  await expect(page.getByLabel("Terminal name")).toBeVisible();
});
