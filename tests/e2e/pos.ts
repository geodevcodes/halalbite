import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { expect, test as base, type Page } from "@playwright/test";
import { API_PORT, UnreliableServer } from "./unreliable-server";

// The local test backend creates this owner and cashier; see its scripts/dev-local.mjs.
export const { SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD, SEED_CASHIER_PIN } = parseEnv(
  readFileSync(
    path.resolve(
      process.env.HALALBITE_SERVER_DIR ?? "../halalbite-server",
      ".env.example",
    ),
    "utf8",
  ),
) as Record<string, string>;

/** Changes the menu the way a manager would, through the API. */
export class Manager {
  constructor(private readonly token: string) {}

  static async signIn(address: string) {
    const response = await fetch(`http://localhost:${API_PORT}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": address },
      body: JSON.stringify({ email: SEED_OWNER_EMAIL, password: SEED_OWNER_PASSWORD }),
    });
    return new Manager((await response.json()).accessToken);
  }

  async send(method: string, route: string, body?: object) {
    const response = await fetch(`http://localhost:${API_PORT}/api/v1${route}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.token}` },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${method} ${route}: ${response.status}`);
    return response.status === 204 ? null : response.json();
  }

  /** Tests share one restaurant, so product names must be unique to a run. */
  async addProduct(name: string, priceMinor: number, extra: object = {}) {
    const category = await this.send("POST", "/categories", { name: `${name} section`, sortOrder: 99 });
    return this.send("POST", "/products", { categoryId: category.id, name, priceMinor, ...extra });
  }
}

export const test = base.extend<{ server: UnreliableServer; manager: Manager }>({
  server: async ({}, provide) => {
    const server = new UnreliableServer();
    await server.goUp();
    await provide(server);
    await server.goDown();
  },
  manager: async ({ server }, provide) => {
    await provide(await Manager.signIn(server.address));
  },
});

export async function connectTerminal(page: Page, server: UnreliableServer, name = "Counter") {
  await page.goto(`${server.url}/terminal`);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.getByLabel("Terminal name").fill(name);
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("Menu stored on this terminal")).toBeVisible();
}

/** Keeps names unique when a test is repeated. */
export const unique = (name: string) => `${name} ${randomUUID().slice(0, 6)}`;

export const syncNow = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

export async function signIn(page: Page, pin = SEED_CASHIER_PIN) {
  await expect(page.getByText("Enter PIN")).toBeVisible();
  // Keys pressed before React attaches its listeners are lost, so use buttons
  // that Playwright waits for.
  for (const digit of pin) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
  await page.getByRole("button", { name: "Login" }).click();
  // "Enter PIN" and "Login" also disappear while a PIN is typed and checked.
  await expect(page.getByRole("button", { name: "Helpdesk & Diagnostics" })).toBeHidden();
}

/** The same on the home screen, where the hub opens. */
export async function signInAtHome(page: Page, pin = SEED_CASHIER_PIN) {
  await expect(page.getByText("Enter PIN")).toBeVisible();
  for (const digit of pin) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page.getByText("Quick Access")).toBeVisible();
}

/** Signs in a manager on a connected terminal, on one of the manager tabs. */
export async function openManager(page: Page, server: UnreliableServer, tab = "") {
  await page.goto(`${server.url}/manager${tab && `?tab=${tab}`}`);
  await page.getByLabel("Manager email").fill(SEED_OWNER_EMAIL);
  await page.getByLabel("Password").fill(SEED_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

/** Opens a part of the manager page from its menu, or on phones from the list. */
export async function openPart(page: Page, name: string) {
  const back = page.getByRole("button", { name: "All manager tools" });
  if (await back.isVisible()) await back.click();
  await page.getByRole("navigation", { name: "Manager tools" }).getByRole("button", { name, exact: true }).click();
}

/** Controls that could not be reached without scrolling sideways. */
export const cutOff = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".desktop-app :is(button, a, input, select, th)")]
      .filter((element) => {
        const { width, right } = element.getBoundingClientRect();
        const isStrip = element.closest("aside.overflow-x-auto");
        return width > 0 && right > window.innerWidth + 1 && !isStrip;
      })
      .map((element) => element.title || element.textContent),
  );

/** Connects the terminal, signs in a cashier and opens Quick Sales. */
export async function openPos(page: Page, server: UnreliableServer) {
  await connectTerminal(page, server);
  await page.goto(`${server.url}/quick-sales`);
  await signIn(page);
  await expect(page.getByText("Ticket is empty")).toBeVisible();
}

export interface Stored {
  orders: { localId: string; number: string; status: string; totalMinor: number; taxMinor: number; discountMinor: number; tableName: string | null; cashierName: string; deviceId: string }[];
  orderItems: { orderId: string; name: string; quantity: number }[];
  payments: { orderId: string; method: string; status: string; tenderedMinor: number; changeMinor: number }[];
  syncQueue: { sequence: number; operationId: string; orderId: string; type: string; status: string }[];
}

/** Reads what is really in the browser's database. */
export const readStored = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("halalbite-pos");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const names = ["orders", "orderItems", "payments", "syncQueue"];
    const tx = db.transaction(names);
    const tables = await Promise.all(
      names.map(
        (name) =>
          new Promise((resolve) => {
            const all = tx.objectStore(name).getAll();
            all.onsuccess = () => resolve([name, all.result]);
          }),
      ),
    );
    db.close();
    return Object.fromEntries(tables as [string, unknown][]);
  }) as unknown as Promise<Stored>;

export const card = (page: Page, text: string) =>
  page.locator(".aspect-square").filter({ hasText: text });

/** Text that is hard to read against what is behind it (WCAG AA, 4.5:1). */
export const hardToRead = (page: Page) =>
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
