import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { connectTerminal, hardToRead, openManager, test, unique } from "./pos";

const SITE = "http://localhost:3210";
const readCode = (png: Buffer) => {
  const { data, width, height } = PNG.sync.read(png);
  return jsQR(new Uint8ClampedArray(data), width, height)?.data;
};
const dish = (page: Page, name: string) => page.getByRole("button").filter({ hasText: name });

// All tests share one restaurant, and it has one customer menu.
test.describe.configure({ mode: "serial" });

const phone = { width: 375, height: 700 };

test("a manager publishes the menu and gets codes that phones can read", async ({ page, server, manager, browser }) => {
  const table = unique("Terrace");
  const { id: tableId } = await manager.send("POST", "/tables", { name: table });
  const name = unique("Suya wrap");
  await manager.addProduct(name, 250_000);
  await manager.send("PUT", "/menu-page", { slug: "first-address", isPublished: false, note: "" });

  await connectTerminal(page, server);
  await openManager(page, server, "customer-menu");
  await expect(page.getByText("Hidden: customers cannot see your menu yet")).toBeVisible();
  const slug = unique("bites").replace(" ", "-");
  await page.getByLabel("Address of your menu", { exact: true }).fill(slug.replace("-", " ").toUpperCase());
  await page.getByLabel(/Message at the top/).fill("Open every day, 9 to 9");
  await page.getByRole("button", { name: "Put the menu online" }).click();
  await expect(page.getByText("Online: anyone with the link")).toBeVisible();
  await expect(page.getByText("Saved. Customers see it within a minute.")).toBeVisible();

  const link = `${server.url}/m/${slug}`;
  await expect(page.getByTestId("menu-link")).toHaveText(link);
  await expect(page.getByText("This is the test version on this computer.")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download QR code" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`menu-qr-${slug}.png`);
  expect(readCode(readFileSync(await file.path()))).toBe(link);

  // What comes out of the printer.
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.emulateMedia({ media: "print" });
  const paper = page.getByTestId("qr-sheet");
  await page.getByRole("button", { name: "Print poster" }).dispatchEvent("click");
  await expect(paper).toContainText("Scan to see our menu");
  expect(readCode(await paper.screenshot())).toBe(link);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "Choose none" }).click();
  await page.getByLabel(table).check();
  await page.emulateMedia({ media: "print" });
  await page.getByRole("button", { name: "Print 1 card" }).dispatchEvent("click");
  await expect(paper).toContainText(table);
  const tableLink = readCode(await paper.locator("svg").screenshot());
  expect(tableLink).toBe(`${link}?t=${tableId}`);

  // A customer scans it.
  const customer = await browser.newPage({ viewport: phone, isMobile: true, hasTouch: true });
  await customer.goto(tableLink!);
  await expect(customer.getByText(table)).toBeVisible();
  await expect(customer.getByText("Open every day, 9 to 9")).toBeVisible();
  await expect(dish(customer, name)).toContainText("₦2,500");

  // Moving the menu keeps the printed code working, and hiding it does not.
  await manager.send("PUT", "/menu-page", { slug: unique("moved").replace(" ", "-"), isPublished: true, note: "" });
  await customer.reload();
  await expect(dish(customer, name)).toBeVisible();
  await manager.send("PUT", "/menu-page", { slug, isPublished: false, note: "" });
  await customer.reload();
  await expect(customer.getByText("No menu here")).toBeVisible();
  await customer.close();
});

test("customers browse, search and open dishes on a phone", async ({ browser, manager }) => {
  const [here, gone] = [unique("Jollof Café"), unique("Moin moin")];
  await manager.addProduct(here, 400_050, { description: `Smoky ${"and slow cooked ".repeat(9)}` });
  await manager.addProduct(gone, 90_000, { isAvailable: false, imageUrl: "https://example.invalid/none.jpg" });
  const slug = unique("menu").replace(" ", "-");
  await manager.send("PUT", "/menu-page", { slug, isPublished: true, note: "" });

  for (const colorScheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport: phone, isMobile: true, hasTouch: true, colorScheme });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) problems.push(m.text());
    });
    await page.goto(`${SITE}/m/${slug}`);
    await expect(dish(page, here)).toContainText("₦4,000.50");
    await expect(dish(page, gone)).toContainText("Sold out");
    // A photo that is gone leaves no broken picture.
    await dish(page, gone).scrollIntoViewIfNeeded();
    await expect(dish(page, gone).locator("img")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(phone.width);
    expect(await hardToRead(page), colorScheme).toEqual([]);

    // The bar marks and opens a category.
    const link = page.getByRole("navigation", { name: "Categories" }).getByRole("link", { name: `${here} section` });
    await link.click();
    await expect(page.getByRole("heading", { name: `${here} section` })).toBeInViewport();
    expect(page.url()).not.toContain("#");

    await page.getByLabel("Search the menu").fill(here.replace("é", "e").toUpperCase());
    await expect(page.getByText("1 dish found")).toBeVisible();
    await dish(page, here).click();
    const details = page.getByRole("dialog");
    await expect(details).toContainText("slow cooked");
    expect(await hardToRead(page), `${colorScheme} details`).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
    await dish(page, here).click(); // opens again after closing it that way
    await details.getByRole("button", { name: "Close" }).click();
    await expect(details).toBeHidden();

    await page.getByLabel("Search the menu").fill("zzzz");
    await expect(page.getByText("Nothing found")).toBeVisible();
    await page.getByRole("button", { name: "Show the whole menu" }).click();
    await expect(dish(page, gone)).toBeVisible();

    // Nothing of the POS reaches a customer's phone.
    expect(
      await page.evaluate(async () => ({
        databases: (await indexedDB.databases()).length,
        workers: (await navigator.serviceWorker.getRegistrations()).length,
        manifest: document.querySelectorAll('link[rel="manifest"]').length,
      })),
    ).toEqual({ databases: 0, workers: 0, manifest: 0 });
    expect(problems).toEqual([]);
    await context.close();
  }
});

test("a shared link shows the restaurant, and unknown addresses are explained", async ({ page, request, manager }) => {
  const { slug } = await manager.send("GET", "/menu-page");
  const { name } = await (await request.get(`http://localhost:8090/api/v1/menus/${slug}`)).json();
  const html = await (
    await request.get(`${SITE}/m/${slug}`, { headers: { "User-Agent": "WhatsApp/2.23.20.0" } })
  ).text();
  expect(html).toContain(`<title>${name} - Menu</title>`);
  expect(html).toContain('property="og:title"');
  expect(html).toContain(`rel="canonical" href="http://localhost:3000/m/${slug}"`);
  const picture = new URL(html.match(/property="og:image" content="([^"]+)"/)![1]);
  const image = await request.get(`${SITE}${picture.pathname}${picture.search}`);
  expect(PNG.sync.read(await image.body())).toMatchObject({ width: 1200, height: 630 });
  // A menu that changes must not keep its old picture.
  expect(image.headers()["cache-control"]).not.toContain("immutable");
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]);
  expect(data).toMatchObject({ "@type": "Restaurant", name });
  expect(data.hasMenu.hasMenuSection.length).toBeGreaterThan(0);
  await page.goto(`${SITE}/m/nobody-has-this`);
  await expect(page.getByText("No menu here")).toBeVisible();
});
