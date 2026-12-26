import { expect, test } from "@playwright/test";
import type { CustomerMenu, Dish } from "@/lib/menu/menu";
import { loadSharePhoto } from "@/lib/menu/share-photo";
import { menuStructuredData } from "@/lib/menu/structured-data";
import { jsonLd, siteAddress } from "@/lib/seo";

const dish = (changes: Partial<Dish> = {}): Dish => ({
  id: "1", name: "Suya", description: null, priceMinor: 250_050, imageUrl: null, isSoldOut: false, ...changes,
});
const menuWith = (...items: Dish[]): CustomerMenu => ({
  slug: "bites", name: "Bites", note: "", address: "", phone: "", currency: "NGN", addedTaxBps: 0,
  categories: [{ id: "c", name: "Grill", items }],
});
const PHOTO = "https://res.cloudinary.com/demo/image/upload/v1/a.webp";

const realFetch = globalThis.fetch;
test.afterEach(() => {
  globalThis.fetch = realFetch;
});
function answer(respond: () => Response) {
  const asked: string[] = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return respond();
  };
  return asked;
}

test("search engines get the dishes, prices and what is sold out", () => {
  const data = menuStructuredData(menuWith(dish(), dish({ isSoldOut: true })), "https://x.test/m/bites");
  const [first, second] = data.hasMenu.hasMenuSection[0].hasMenuItem;
  expect(first.offers).toMatchObject({ price: "2500.50", priceCurrency: "NGN", availability: "https://schema.org/InStock" });
  expect(second.offers.availability).toBe("https://schema.org/SoldOut");
  expect(data).not.toHaveProperty("address");
});

test("links use the site's own domain, and the usual address until there is one", () => {
  const address = (env: Record<string, string>) => siteAddress(env).origin;
  expect(address({})).toBe("http://localhost:3000");
  expect(address({ VERCEL: "1" })).toBe("https://halalbite-pos.vercel.app");
  expect(address({ VERCEL_PROJECT_PRODUCTION_URL: "halalbite-mu.vercel.app" })).toBe("https://halalbite-pos.vercel.app");
  expect(address({ VERCEL_PROJECT_PRODUCTION_URL: "halalbite.com" })).toBe("https://halalbite.com");
  expect(address({ VERCEL_PROJECT_PRODUCTION_URL: "a.com", NEXT_PUBLIC_SITE_URL: "https://b.com" })).toBe("https://b.com");
});

test("a name cannot break out of the page's script", () => {
  const { __html } = jsonLd({ name: "</script><script>alert(1)</script>" });
  expect(__html).not.toContain("<");
  expect(JSON.parse(__html).name).toBe("</script><script>alert(1)</script>");
});

test("the shared picture asks only the photo store, for a format it can draw", async () => {
  const asked = answer(() => new Response("jpeg", { headers: { "content-type": "image/jpeg" } }));
  const other = dish({ imageUrl: "http://169.254.169.254/latest" });
  expect(await loadSharePhoto(menuWith(other))).toBeNull();
  expect(asked).toEqual([]);
  expect(await loadSharePhoto(menuWith(other, dish({ imageUrl: PHOTO })))).toBe("data:image/jpeg;base64,anBlZw==");
  expect(asked).toEqual([expect.stringMatching(/\/upload\/.*f_jpg.*\/v1\/a\.webp$/)]);
});

test("a photo that does not load is left out", async () => {
  const menu = menuWith(dish({ imageUrl: PHOTO }));
  answer(() => new Response("no", { status: 404 }));
  expect(await loadSharePhoto(menu)).toBeNull();
  answer(() => new Response("<html>", { headers: { "content-type": "text/html" } }));
  expect(await loadSharePhoto(menu)).toBeNull();
  answer(() => {
    throw new TypeError("offline");
  });
  expect(await loadSharePhoto(menu)).toBeNull();
});
