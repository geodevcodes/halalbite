import { expect } from "@playwright/test";
import { cutOff, hardToRead, openManager, openPart, test } from "./pos";

for (const [name, width, height] of [["tablet", 768, 1024], ["computer", 1440, 900]] as const) {
  test(`the side menu stays in view on a ${name}`, async ({ page, server }) => {
    await page.setViewportSize({ width, height });
    await openManager(page, server, "stock");
    const menu = page.getByRole("navigation", { name: "Manager tools" });
    const stock = menu.getByRole("button", { name: "Stock", exact: true });
    await expect(stock).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Loading...")).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(stock).toBeInViewport({ ratio: 1 });

    // Back goes to the part before, and keeps the sign-in.
    await openPart(page, "Tables");
    await expect(page.getByRole("region", { name: "Tables", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("region", { name: "Stock" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
    expect(await hardToRead(page)).toEqual([]);
  });
}

test("the menu counts what needs a manager", async ({ page, server }) => {
  let sales = [
    { id: "a", type: "ORDER_CREATE", orderNumber: "1-0001", createdAt: new Date().toISOString(), issues: [{ message: "Below zero." }] },
  ];
  await page.route(/\/sync\/operations\?status=/, (route) => route.fulfill({ json: sales }));
  await page.route(/\/sync\/operations\/a\//, (route) => {
    sales = [];
    return route.fulfill({ json: {} });
  });
  await openManager(page, server, "sales");
  const entry = page.getByRole("navigation", { name: "Manager tools" }).getByRole("button", { name: "Flagged sales", exact: true });
  await expect(entry).toHaveAccessibleDescription("1 to check");
  await expect(entry).toContainText("1");
  await page.getByRole("button", { name: "Mark as checked" }).click();
  await expect(page.getByText("Nothing to check.")).toBeVisible();
  await expect(entry).toHaveText("Flagged sales");
});
