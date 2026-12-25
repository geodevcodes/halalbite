import { expect, type Page } from "@playwright/test";
import { connectTerminal, openManager, openPos, test, unique } from "./pos";

const SCREENS = [
  "/",
  "/quick-sales",
  "/sales-room",
  "/order-summary",
  "/kitchen",
  "/dashboard",
  "/transactions",
  "/sales-report",
  "/terminal",
  "/manager",
  "/activate",
];
const SITE = "http://localhost:3210";

const toggle = (page: Page) =>
  page.getByRole("button", { name: "Switch between light and dark mode" });

const chooseLight = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("theme", "light"));

/** Text that is hard to read against what is behind it (WCAG AA, 4.5:1). */
const hardToRead = (page: Page) =>
  page.evaluate(() => {
    const context = document
      .createElement("canvas")
      .getContext("2d", { willReadFrequently: true })!;
    const parse = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    const over = (top: number[], below: number[]) =>
      below.map((value, i) => (top[i] * top[3] + value * (255 - top[3])) / 255);
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((value) => {
        const part = value / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    const found = new Set<string>();
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      const text = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent!.trim())
        .join("");
      if (!/\w/.test(text) || !element.checkVisibility() || element.tagName === "OPTION") continue;
      const chain: HTMLElement[] = [];
      for (let e: HTMLElement | null = element; e; e = e.parentElement) chain.push(e);
      const styles = chain.map((e) => getComputedStyle(e));
      // Disabled controls are faded, and a photo has no single colour.
      if (styles.some((s) => s.opacity !== "1" || s.backgroundImage !== "none")) continue;
      const behind = styles.reduceRight(
        (below, style) => over(parse(style.backgroundColor), below),
        [255, 255, 255],
      );
      const color = element instanceof SVGElement ? styles[0].fill : styles[0].color;
      const [a, b] = [luminance(over(parse(color), behind)), luminance(behind)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) found.add(`${ratio.toFixed(1)} "${text.slice(0, 30)}" ${element.getAttribute("class")}`);
    }
    return [...found];
  });

test("the switch works, is remembered, and other windows follow", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (/hydrat|script tag/i.test(message.text())) problems.push(message.text());
  });
  const html = page.locator("html");
  await page.goto(`${SITE}/quick-sales`);
  await expect(html).toHaveClass(/\bdark\b/);
  const other = await context.newPage();
  await other.goto(`${SITE}/kitchen`);

  await page.bringToFront();
  await toggle(page).click();
  await expect(html).toHaveClass(/\blight\b/);
  await expect(html).not.toHaveClass(/theme-changing/);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#ffffff");
  await expect(other.locator("html")).toHaveClass(/\blight\b/);

  await page.reload();
  await expect(html).toHaveClass(/\blight\b/);
  await toggle(page).click();
  await expect(html).toHaveClass(/\bdark\b/);
  expect(problems).toEqual([]);
});

test("switching in the middle of a sale keeps the ticket", async ({ page, server }) => {
  await openPos(page, server);
  await page.getByText("Fried rice").first().click();
  await expect(page.getByTitle("Remove")).toHaveCount(1);
  await toggle(page).click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await expect(page.getByTitle("Remove")).toHaveCount(1);
});

test("every screen has a switch and readable text in light mode", async ({ page, server }) => {
  await chooseLight(page);
  await page.goto(server.url);
  await expect(page.getByText("Connect this terminal to your restaurant")).toBeVisible();
  expect.soft(await hardToRead(page), "not connected").toEqual([]);
  await openPos(page, server);
  for (const path of SCREENS) {
    await page.goto(server.url + path);
    await expect(toggle(page)).toBeInViewport({ ratio: 1 });
    if (path !== "/activate") await expect(page.getByTestId("terminal-name").first()).toBeVisible();
    expect.soft(await hardToRead(page), path).toEqual([]);
  }
  await page.goto(server.url);
  await page.getByRole("button", { name: "Logout" }).click();
  await expect(page.getByText("Enter PIN")).toBeVisible();
  expect.soft(await hardToRead(page), "PIN").toEqual([]);
});

test("pop-ups are readable in light mode", async ({ page, server, manager }) => {
  const table = unique("L");
  await manager.send("POST", "/tables", { name: table });
  await chooseLight(page);
  const check = async (name: string) => {
    await page.waitForTimeout(250);
    expect.soft(await hardToRead(page), name).toEqual([]);
    // The screen behind a pop-up is dimmed, not hidden.
    for (const layer of await page.locator(".fixed.inset-0").all()) {
      await expect.soft(layer, name).toHaveCSS("background-color", "rgba(41, 37, 36, 0.45)");
    }
  };

  await openPos(page, server);
  await page.getByText("Fried rice").first().click();
  await page.getByTitle("Edit Order Type / Customer").click();
  await check("customer");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Quick Pay" }).click();
  await check("quick pay");
  await page.getByRole("button", { name: "Next Order" }).click();
  await page.getByText("Fried rice").first().click();
  await page.getByRole("button", { name: "Payment" }).click();
  await page.getByRole("button", { name: "Other Payment" }).click();
  await check("other payment");
  await page.getByRole("button", { name: "Cash", exact: true }).click();
  await check("payment");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Payment" }).click();
  await check("paid");

  await page.goto(`${server.url}/sales-room`);
  await page.getByText(table, { exact: true }).click();
  await page.getByText("Fried rice").first().click();
  await page.getByRole("button", { name: "Order", exact: true }).click();
  await page.getByRole("button", { name: /Return to Rooms/ }).click();
  await page.getByText(table, { exact: true }).click();
  await check("table");

  await page.goto(`${server.url}/order-summary`);
  await page.getByRole("row").nth(1).click();
  await expect(page.getByRole("button", { name: "Settle Order" })).toBeVisible();
  await check("order");
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await check("receipt");

  await page.goto(server.url);
  await page.getByRole("button", { name: "Helpdesk & Diagnostics" }).click();
  await check("helpdesk");

  await page.goto(`${server.url}/kitchen`);
  await check("open kitchen tickets");
  await page.getByTitle("Print kitchen order").first().click();
  await check("kitchen ticket");
  await page.getByRole("button", { name: "Close" }).click();
  const start = page.getByRole("button", { name: "Start" }).first();
  await start.click();
  await check("cooking");
  await page.getByRole("button", { name: "Mark Done" }).first().click();
  await page.getByRole("button", { name: /^Completed/ }).click();
  await expect(page.getByRole("button", { name: "Recall to Kitchen" }).first()).toBeVisible();
  await check("completed kitchen tickets");

  await page.goto(`${server.url}/dashboard`);
  await expect(page.getByText("Recent Invoices")).toBeVisible();
  await check("dashboard");
  await page.getByRole("button", { name: "All terminals" }).click();
  await check("dashboard sign-in");

  await page.goto(`${server.url}/transactions`);
  await expect(page.getByRole("button", { name: /^Open order/ }).first()).toBeVisible();
  await check("transactions");
  await page.getByRole("button", { name: /^Open order/ }).first().click();
  await check("transaction details");
  await page.goto(`${server.url}/sales-report`);
  await expect(page.getByRole("region", { name: "Items sold" })).toBeVisible();
  await check("sales report");
});

test("a connected terminal is readable in light mode, also offline", async ({ page, server }) => {
  await chooseLight(page);
  await openPos(page, server);
  expect.soft(await hardToRead(page), "connected").toEqual([]);
  await page.goto(`${server.url}/terminal`);
  await expect(page.getByText("Menu stored on this terminal")).toBeVisible();
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page.getByLabel("Your name", { exact: true }).fill("Someone");
  expect.soft(await hardToRead(page), "terminal").toEqual([]);

  await server.goDown();
  await page.reload();
  await expect(page.getByRole("button", { name: "Connection: Offline" })).toBeVisible();
  await page.getByRole("button", { name: "Connection: Offline" }).click();
  expect.soft(await hardToRead(page), "offline").toEqual([]);
});

test("menu management is readable in light mode", async ({ page, server }) => {
  await chooseLight(page);
  await connectTerminal(page, server);
  await openManager(page, server, "categories");
  await expect(page.getByRole("listitem", { name: "Drinks", exact: true })).toBeVisible();
  expect.soft(await hardToRead(page), "categories").toEqual([]);
  await page.getByRole("button", { name: "Menu items", exact: true }).click();
  const item = page.getByRole("listitem", { name: "Fried rice", exact: true });
  await item.getByRole("button", { name: "Delete Fried rice" }).click();
  expect.soft(await hardToRead(page), "menu items").toEqual([]);
  await item.getByRole("button", { name: "Keep" }).click();
  await item.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect.soft(await hardToRead(page), "form").toEqual([]);
});

test("cashiers and terminals are readable in light mode", async ({ page, server }) => {
  await chooseLight(page);
  await page.goto(`${server.url}/terminal`);
  await page.getByRole("button", { name: "Connection code" }).click();
  expect.soft(await hardToRead(page), "connection code").toEqual([]);
  await connectTerminal(page, server);
  await openManager(page, server, "tables");
  await expect(page.getByLabel("New table")).toBeVisible();
  expect.soft(await hardToRead(page), "tables").toEqual([]);
  await openManager(page, server, "cashiers");
  await page.getByRole("button", { name: "Delete Cashier", exact: true }).click();
  await page.getByRole("button", { name: "Add cashier" }).click();
  expect.soft(await hardToRead(page), "cashiers").toEqual([]);
  await page.getByRole("button", { name: "Terminals", exact: true }).click();
  await page.getByLabel("New terminal").fill("Light bar");
  await page.getByRole("button", { name: "Add terminal" }).click();
  await expect(page.getByTestId("connection-code")).toBeVisible();
  await page.getByRole("button", { name: /^Delete / }).last().click();
  expect.soft(await hardToRead(page), "terminals").toEqual([]);
  await page.getByRole("button", { name: "Managers", exact: true }).click();
  await page.getByLabel("New manager's name").fill("Light");
  await page.getByLabel("New manager's email").fill(`${unique("light").replace(" ", "")}@halalbite.test`);
  await page.getByRole("button", { name: "Add manager" }).click();
  await expect(page.getByTestId("connection-code")).toBeVisible();
  expect.soft(await hardToRead(page), "managers").toEqual([]);
  await page.getByRole("button", { name: "My PIN", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save PIN" })).toBeVisible();
  expect.soft(await hardToRead(page), "my pin").toEqual([]);
});

test("the choice survives an offline restart, even on the fallback page", async ({ page, server }) => {
  await connectTerminal(page, server);
  await toggle(page).click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await server.goDown();
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await page.goto(`${server.url}/no-such-page`);
  await expect(page.getByText("This page needs an internet connection")).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 244, 241)");
});
