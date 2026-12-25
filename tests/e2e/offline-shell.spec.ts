import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, test as base, type Page } from "@playwright/test";
import { connectTerminal, SEED_CASHIER_PIN, signIn } from "./pos";
import { UnreliableServer } from "./unreliable-server";

const test = base.extend<{ server: UnreliableServer }>({
  server: async ({}, provide) => {
    const server = new UnreliableServer();
    await server.goUp();
    await provide(server);
    await server.goDown();
  },
});

const NOTICE = "Connect this terminal to your restaurant";
const SCREENS = [
  ...["/", "/quick-sales", "/sales-room", "/rooms", "/order-summary", "/dashboard", "/transactions", "/sales-report", "/x-report", "/z-report"].map(
    (path) => ({ path, text: NOTICE }),
  ),
  { path: "/kitchen", text: "to see its kitchen orders" },
  { path: "/kitchen-display", text: "to see its kitchen orders" },
  { path: "/activate", text: "Choose your password and PIN" },
  { path: "/manager", text: "Connect this terminal to a restaurant first" },
];

/** Opens the POS and waits until the offline shell is installed. */
async function installShell(page: Page, server: UnreliableServer) {
  await page.goto(server.url);
  await expect(
    page.getByText("HalalBite can now open without internet."),
  ).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

/** The same on a connected terminal, with a cashier signed in on the hub. */
async function openHub(page: Page, server: UnreliableServer) {
  await connectTerminal(page, server);
  await page.goto(server.url);
  await logIn(page);
}

async function logIn(page: Page) {
  // Keys pressed before React attaches its listeners are lost, so retry.
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.keyboard.type(SEED_CASHIER_PIN);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Quick Access")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 10_000 });
}

const shellCaches = (page: Page) =>
  page.evaluate(async () =>
    (await caches.keys()).filter((k) => k.startsWith("halalbite-shell-")),
  );

/** Asks for an update the way returning to the tab does. */
const checkForUpdate = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

const updateButton = (page: Page) =>
  page.getByRole("button", { name: "Update now" });

test("is installable", async ({ page, server }) => {
  await installShell(page, server);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send(
    "Page.getInstallabilityErrors",
  );
  // Playwright windows are incognito, which is the only accepted objection.
  expect(
    installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito"),
  ).toEqual([]);
});

test("every screen opens and refreshes with the server gone", async ({ page, server }) => {
  await installShell(page, server);
  await server.goDown();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  for (const screen of SCREENS) {
    await page.goto(server.url + screen.path);
    await expect(page.getByText(screen.text).first()).toBeVisible();
    await page.reload();
    await expect(page.getByText(screen.text).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("every screen of a connected terminal opens with the server gone", async ({ page, server }) => {
  await openHub(page, server);
  await server.goDown();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const { path } of SCREENS.filter(({ path }) => path !== "/activate")) {
    await page.goto(server.url + path);
    await expect(page.getByTestId("terminal-name").first(), path).toHaveText("Counter");
    await expect(page.getByText(NOTICE)).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test("styles and fonts are available offline", async ({ page, server }) => {
  await installShell(page, server);
  await server.goDown();
  await page.goto(`${server.url}/manager`);
  await expect(page.locator("header").first()).toHaveCSS("height", "56px");
  const failed = await page.evaluate(async () => {
    const results = await Promise.allSettled(
      [...document.fonts]
        .filter((font) => font.family.includes("Geist") && !font.family.includes("Fallback"))
        .map((font) => font.load()),
    );
    return { total: results.length, failed: results.filter((r) => r.status === "rejected").length };
  });
  expect(failed.total).toBeGreaterThan(0);
  expect(failed.failed).toBe(0);
});

test("moving between screens offline does not reload the app", async ({ page, server }) => {
  await connectTerminal(page, server);
  await server.goDown();
  await page.goto(server.url);
  await logIn(page);
  await page.evaluate(() => Object.assign(window, { stillSamePage: true }));

  await page.getByText("Rooms", { exact: true }).click();
  await page.waitForURL("**/sales-room");
  await page.getByRole("button", { name: "Take Away" }).click();
  await page.getByRole("button", { name: "New Order" }).click();
  await page.waitForURL("**/quick-sales?mode=takeaway");
  await expect(page.getByText("Ticket is empty")).toBeVisible();

  expect(await page.evaluate(() => "stillSamePage" in window)).toBe(true);
});

test("query strings survive an offline refresh", async ({ page, server }) => {
  await connectTerminal(page, server);
  await server.goDown();
  await page.goto(`${server.url}/quick-sales?mode=delivery&customer=Tariq`);
  await signIn(page);
  await page.reload();
  await expect(page.getByText("Tariq").first()).toBeVisible();
});

test("the POS opens after the browser is closed and reopened offline", async ({ server }) => {
  const profile = await mkdtemp(path.join(tmpdir(), "halalbite-e2e-"));
  const open = () =>
    chromium.launchPersistentContext(profile, {
      channel: "chrome",
      viewport: { width: 1440, height: 900 },
    });
  try {
    const first = await open();
    const before = await first.newPage();
    await installShell(before, server);
    await connectTerminal(before, server);
    await first.close();
    await server.goDown();

    const second = await open();
    const page = await second.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(server.url);
    await logIn(page);
    expect(errors).toEqual([]);
    await second.close();
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
});

test("an unknown page offline shows the fallback", async ({ page, server }) => {
  await installShell(page, server);
  await server.goDown();
  await page.goto(`${server.url}/not-a-screen`);
  await expect(page.getByText("This page needs an internet connection")).toBeVisible();
  await page.getByRole("link", { name: "Open the POS" }).click();
  await expect(page.getByText(NOTICE)).toBeVisible();
});

test("API responses are never cached", async ({ page, server }) => {
  await installShell(page, server);
  const before = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    return (await cache.keys()).length;
  });
  server.requests = [];
  await page.evaluate(async () => {
    await fetch("/api/v1/orders");
    await fetch("/api/v1/orders");
  });
  expect(server.requests.filter((r) => r === "/api/v1/orders")).toHaveLength(2);
  const after = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    return {
      count: (await cache.keys()).length,
      api: !!(await caches.match("/api/v1/orders")),
    };
  });
  expect(after).toEqual({ count: before, api: false });
});

test("an update waits for the cashier and keeps local data", async ({ page, server }) => {
  await openHub(page, server);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("update-test", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("orders");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("orders", "readwrite");
          tx.objectStore("orders").put({ total: 3500 }, "order-1");
          tx.oncomplete = () => { open.result.close(); resolve(); };
        };
      }),
  );

  await server.deploy("second-build");
  await checkForUpdate(page);
  await expect(updateButton(page)).toBeVisible();
  // Still logged in: nothing reloaded on its own.
  await expect(page.getByText("Quick Access")).toBeVisible();

  // The prompt stays out of the way while an order is being entered.
  await page.getByText("Quick Sales", { exact: true }).click();
  await page.waitForURL("**/quick-sales");
  await expect(page.getByText("Ticket is empty")).toBeVisible();
  await expect(updateButton(page)).toBeHidden();
  await page.getByTitle("Return to Dashboard Hub").click();

  await Promise.all([page.waitForEvent("load"), updateButton(page).click()]);
  await expect(page.getByText("Quick Access")).toBeVisible();
  expect(await page.content()).toContain("second-build");

  const saved = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open("update-test", 1);
        open.onsuccess = () => {
          const get = open.result.transaction("orders").objectStore("orders").get("order-1");
          get.onsuccess = () => resolve(get.result);
        };
      }),
  );
  expect(saved).toEqual({ total: 3500 });

  await server.goDown();
  await page.reload();
  await expect(page.getByText("Quick Access")).toBeVisible();
});

test("only the current and previous builds are kept", async ({ page, server }) => {
  await installShell(page, server);
  for (const build of ["build-two", "build-three"]) {
    await server.deploy(build);
    await checkForUpdate(page);
    await Promise.all([page.waitForEvent("load"), updateButton(page).click()]);
    await expect(page.getByText(NOTICE)).toBeVisible();
  }
  await expect
    .poll(async () => (await shellCaches(page)).sort())
    .toEqual(["halalbite-shell-build-three", "halalbite-shell-build-two"]);
});

test("a second window is not reloaded by an update", async ({ page, server }) => {
  await connectTerminal(page, server);
  const other = await page.context().newPage();
  await other.goto(`${server.url}/quick-sales`);
  await signIn(other);
  await other.getByText("Fried rice").first().click();
  await expect(other.getByText("₦4,000 × 1")).toBeVisible();

  await server.deploy("second-build");
  await page.bringToFront();
  await page.goto(server.url);
  await checkForUpdate(page);
  await Promise.all([page.waitForEvent("load"), updateButton(page).click()]);
  await expect(page.getByText("Quick Access")).toBeVisible();
  await expect(other.getByText("₦4,000 × 1")).toBeVisible();
});

test("a download cut off halfway leaves the old version working", async ({ page, server }) => {
  await installShell(page, server);
  const before = await shellCaches(page);
  await server.deploy("broken-build");
  server.breakPath = "/kitchen";
  server.requests = [];
  await checkForUpdate(page);
  await expect.poll(() => server.requests.some((r) => r.includes("/kitchen"))).toBe(true);
  await expect.poll(() => shellCaches(page)).toEqual(before);
  await expect(updateButton(page)).toBeHidden();

  await server.goDown();
  await page.goto(`${server.url}/kitchen`);
  await expect(page.getByText("to see its kitchen orders").first()).toBeVisible();
});

test("a Wi-Fi login page is not stored as the POS", async ({ page, server }) => {
  await installShell(page, server);
  const before = await shellCaches(page);
  await server.deploy("portal-build");
  server.captivePortalHtml = "<h1>Log in to Cafe Wi-Fi</h1>";
  server.requests = [];
  await checkForUpdate(page);
  await expect.poll(() => server.requests.some((r) => r.startsWith("/icons/"))).toBe(true);
  await expect.poll(() => shellCaches(page)).toEqual(before);
  await expect(updateButton(page)).toBeHidden();
  await page.reload();
  await expect(page.getByText(NOTICE)).toBeVisible();
});
