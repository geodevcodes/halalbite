import { expect, test, type APIRequestContext } from "@playwright/test";
import { PNG } from "pngjs";

const SITE = "http://localhost:3210";
const WHATSAPP = { "User-Agent": "WhatsApp/2.23.20.0" };

const read = async (request: APIRequestContext, path: string) =>
  (await request.get(`${SITE}${path}`, { headers: WHATSAPP })).text();
const tag = (html: string, name: string) =>
  html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1];

/** Shared links carry the public address, and the tests run on another. */
async function loadPicture(request: APIRequestContext, address: string) {
  const { pathname, search } = new URL(address);
  const response = await request.get(`${SITE}${pathname}${search}`);
  expect(response.headers()["content-type"]).toBe("image/png");
  const { width, height } = PNG.sync.read(await response.body());
  expect({ width, height }).toEqual({ width: 1200, height: 630 });
  return response;
}

test("a shared link to the POS has a title, text and picture", async ({ request }) => {
  const html = await read(request, "/");
  expect(html).toContain("<title>HalalBite POS | Offline Restaurant Management System</title>");
  expect(tag(html, "og:title")).toBe("HalalBite POS | Offline Restaurant Management System");
  expect(tag(html, "og:description")).toBe(tag(html, "description"));
  expect(tag(html, "twitter:card")).toBe("summary_large_image");
  expect(tag(html, "twitter:image")).toBe(tag(html, "og:image"));
  await loadPicture(request, tag(html, "og:image")!);
});

test("search engines are shown the start page, and none of the staff pages", async ({ request }) => {
  expect(tag(await read(request, "/"), "robots")).toContain("index, follow");
  for (const page of ["/manager", "/quick-sales", "/z-report", "/activate", "/kitchen"]) {
    const html = await read(request, page);
    expect(tag(html, "robots"), page).toBe("noindex, follow");
    expect(html, page).toMatch(/<title>[^<|]+ \| HalalBite POS<\/title>/);
    expect(html, page).not.toContain('rel="canonical"');
  }
  const robots = await read(request, "/robots.txt");
  expect(robots).toContain("Disallow: /api/");
  expect(robots).toMatch(/Sitemap: http.*\/sitemap\.xml/);
  expect((await read(request, "/sitemap.xml")).match(/<loc>/g)).toHaveLength(1);
});

test("a menu that is not there still gets a picture, but is not listed", async ({ request }) => {
  expect(tag(await read(request, "/m/nobody-has-this"), "robots")).toContain("noindex");
  const response = await loadPicture(
    request,
    `${SITE}/m/nobody-has-this/${(await read(request, "/m/nobody-has-this")).match(/opengraph-image[^"&]*/)![0]}`,
  );
  expect(response.headers()["cache-control"]).toContain("max-age=60");
});
