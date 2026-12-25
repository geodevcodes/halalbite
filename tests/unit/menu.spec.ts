import { expect, test } from "@playwright/test";
import jsQR from "jsqr";
import { fitPhoto, formatPrice, searchMenu, tableLabel, type MenuSection } from "../../lib/menu/menu";
import { qrPath } from "../../lib/manager/qr-code";

const dish = (name: string, description: string | null = null) => ({
  id: name, name, description, priceMinor: 100, imageUrl: null, isSoldOut: false,
});
const sections: MenuSection[] = [
  { id: "1", name: "Rice", items: [dish("Jollof rice", "With grilled chicken"), dish("Fried rice")] },
  { id: "2", name: "Drinks", items: [dish("Café latte"), dish("Zobo")] },
];
const find = (query: string) =>
  searchMenu(sections, query).flatMap(({ items }) => items.map(({ name }) => name));

test("the search finds dishes by name, description and category", () => {
  expect(find("  ")).toHaveLength(4);
  expect(find("cafe")).toEqual(["Café latte"]);
  expect(find("CHICKEN jollof")).toEqual(["Jollof rice"]);
  expect(find("drinks")).toEqual(["Café latte", "Zobo"]);
  expect(searchMenu(sections, "pizza")).toEqual([]);
});

test("prices show kobo only when there are some", () => {
  expect(formatPrice(400_000, "NGN")).toBe("₦4,000");
  expect(formatPrice(400_050, "NGN")).toBe("₦4,000.50");
  expect(formatPrice(1_000, "GHS")).toBe("GHS 10");
});

test("guests read table names in full", () => {
  expect(["T 1", "t12", "table 3", "Garden 1", "Terrace", "T"].map(tableLabel)).toEqual([
    "Table 1", "Table 12", "Table 3", "Garden 1", "Terrace", "T",
  ]);
});

test("photos are asked for in the size shown, and other addresses are kept", () => {
  const base = "https://res.cloudinary.com/demo/image/upload/";
  expect(fitPhoto(`${base}v1/a/b.jpg`, 256)).toBe(
    `${base}c_fill,g_auto,ar_4:3,w_256,f_auto,q_auto/v1/a/b.jpg`,
  );
  const changed = `${base}w_100/v1/b.jpg`;
  expect(fitPhoto(changed, 256)).toBe(changed);
  expect(fitPhoto("https://example.com/a.jpg", 256)).toBe("https://example.com/a.jpg");
});

test("a QR reader reads back what the code was made from", () => {
  const link = "https://halalbite-pos.vercel.app/m/bite-more?t=676c0f1e2b3a4d5e6f708192";
  const { path, size } = qrPath(link);
  const scale = 4;
  const side = size * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (const [, x, y] of path.matchAll(/M(\d+) (\d+)/g)) {
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        pixels.fill(0, ((+y * scale + dy) * side + +x * scale + dx) * 4, ((+y * scale + dy) * side + +x * scale + dx) * 4 + 3);
      }
    }
  }
  expect(jsQR(pixels, side, side)?.data).toBe(link);
});
