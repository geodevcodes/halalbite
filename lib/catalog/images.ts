import type { PosDatabase } from "@/lib/db/pos-db";

/** Read by pwa/service-worker.js. Keep the names in step. */
const IMAGE_CACHE = "halalbite-product-images";
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/**
 * Keeps a copy of every product photo for offline use and removes unused ones.
 * Photos are optional: one that cannot be fetched is tried again next time.
 */
export async function syncProductImages(db: PosDatabase) {
  if (!("caches" in globalThis)) return;
  const products = await db.products.toArray();
  const wanted = new Set(
    products.flatMap(({ imageUrl }) =>
      imageUrl ? [new URL(imageUrl).href] : [],
    ),
  );
  const cache = await caches.open(IMAGE_CACHE);
  const stored = new Set<string>();
  for (const request of await cache.keys()) {
    if (wanted.has(request.url)) stored.add(request.url);
    else await cache.delete(request);
  }

  for (const url of wanted) {
    if (stored.has(url)) continue;
    try {
      const response = await fetch(url, { mode: "cors", credentials: "omit" });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.startsWith("image/")) continue;
      const image = await response.blob();
      if (image.size > MAX_IMAGE_BYTES) continue;
      await cache.put(
        url,
        new Response(image, { headers: { "content-type": type } }),
      );
    } catch {
      // Offline, or the image host does not allow copies.
    }
  }
}
