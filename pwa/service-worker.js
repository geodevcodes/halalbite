/**
 * HalalBite POS service worker (template).
 *
 * scripts/generate-sw.mjs fills in the manifest after `next build` and writes
 * the result to public/sw.js. Edit this file, never public/sw.js.
 *
 * Rules this worker follows:
 *  - It stores only the files listed in the build manifest, so API responses
 *    and tokens can never end up in a cache.
 *  - Product photos are stored by lib/catalog/images.ts; it only reads them.
 *  - Each build has its own cache, filled completely or not at all, so one
 *    page never mixes files from two builds.
 *  - It only ever deletes caches that start with CACHE_PREFIX. It never touches
 *    IndexedDB, where transaction data is kept.
 */

/** @type {{version: string, routes: {path: string, segments: string[]}[], assets: string[], files: string[], fallback: string}} */
const MANIFEST = self.__SHELL_MANIFEST__;

const CACHE_PREFIX = "halalbite-shell-";
const CACHE_NAME = CACHE_PREFIX + MANIFEST.version;
const IMAGE_CACHE = "halalbite-product-images";
const INSTALLED_AT_KEY = "/__shell/installed-at";

const ROUTES = new Set(MANIFEST.routes.map((route) => route.path));
const FILES = new Set([...MANIFEST.files, MANIFEST.fallback]);

// --- Cache keys -----------------------------------------------------------
// One URL has several representations in Next.js: the HTML document, the full
// RSC payload, and prefetched segments. Each gets its own key.

const htmlKey = (path) => `/__shell/html${path}`;
const rscKey = (path) => `/__shell/rsc${path}`;
const segmentKey = (path, segment) =>
  `/__shell/segment${path}?segment=${encodeURIComponent(segment)}`;

// --- Install --------------------------------------------------------------

/**
 * Copies a response so it carries no URL and no "redirected" flag. The browser
 * refuses redirected responses for page loads, and the Next.js router would
 * read the cached URL as the address of the page.
 */
async function detach(response) {
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

async function fetchChecked(url, init) {
  const response = await fetch(url, { credentials: "same-origin", ...init });
  if (response.status !== 200) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response;
}

/** Wi-Fi login pages answer every request with a 200 HTML page. Reject those. */
function assertContentType(url, response, isExpected) {
  const type = response.headers.get("content-type") || "";
  if (!isExpected(type)) {
    throw new Error(`${url} returned unexpected content type "${type}"`);
  }
}

async function storeRoute(cache, { path, segments }) {
  const html = await fetchChecked(path, { cache: "no-store" });
  assertContentType(path, html, (type) => type.includes("text/html"));
  // A page from another build would load scripts this cache does not hold.
  if (!(await html.clone().text()).includes(MANIFEST.version)) {
    throw new Error(`${path} belongs to a different build`);
  }
  await cache.put(htmlKey(path), await detach(html));

  const storePayload = async (key, headers) => {
    const response = await fetchChecked(`${path}?_rsc=`, {
      cache: "no-store",
      headers: { rsc: "1", ...headers },
    });
    assertContentType(key, response, (type) =>
      type.includes("text/x-component"),
    );
    await cache.put(key, await detach(response));
  };

  await storePayload(rscKey(path), {});
  await Promise.all(
    segments.map((segment) =>
      storePayload(segmentKey(path, segment), {
        "next-router-prefetch": "1",
        "next-router-segment-prefetch": segment,
      }),
    ),
  );
}

async function storeAsset(cache, url) {
  // File names contain a content hash, so an earlier build's copy is identical.
  const existing = await matchInAnyShellCache(url);
  if (existing) {
    await cache.put(url, existing);
    return;
  }
  const response = await fetchChecked(url);
  assertContentType(url, response, (type) => !type.includes("text/html"));
  await cache.put(url, await detach(response));
}

async function storeFile(cache, url) {
  const response = await fetchChecked(url, { cache: "no-store" });
  assertContentType(
    url,
    response,
    (type) => type.includes("text/html") === url.endsWith(".html"),
  );
  await cache.put(url, await detach(response));
}

async function installShell() {
  const cache = await caches.open(CACHE_NAME);
  try {
    // Waits for every download, so none is still writing when a failed install
    // is cleaned up below.
    const results = await Promise.allSettled([
      ...MANIFEST.assets.map((url) => storeAsset(cache, url)),
      ...[...FILES].map((url) => storeFile(cache, url)),
      ...MANIFEST.routes.map((route) => storeRoute(cache, route)),
    ]);
    const failed = results.find(({ status }) => status === "rejected");
    if (failed) throw failed.reason;
    await cache.put(INSTALLED_AT_KEY, new Response(String(Date.now())));
  } catch (error) {
    // Failing the install keeps the previous version in charge. The browser
    // tries again on the next update check.
    await caches.delete(CACHE_NAME);
    throw error;
  }
}

// --- Activate -------------------------------------------------------------

async function shellCacheNames() {
  return (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX));
}

async function installedAt(name) {
  const response = await caches.match(INSTALLED_AT_KEY, { cacheName: name });
  return response ? Number(await response.text()) : 0;
}

/**
 * Keeps this build and the one before it. Another window may still be running
 * the previous build and need scripts it has not loaded yet.
 */
async function removeOldShells() {
  const others = await Promise.all(
    (await shellCacheNames())
      .filter((name) => name !== CACHE_NAME)
      .map(async (name) => ({ name, at: await installedAt(name) })),
  );
  others.sort((a, b) => b.at - a.at);
  await Promise.all(others.slice(1).map(({ name }) => caches.delete(name)));
}

// --- Fetch ----------------------------------------------------------------

async function matchInShell(key) {
  const cache = await caches.open(CACHE_NAME);
  return cache.match(key, { ignoreVary: true });
}

async function matchInAnyShellCache(key) {
  for (const cacheName of await shellCacheNames()) {
    // Not caches.open(): it would recreate a cache deleted in the meantime.
    const response = await caches.match(key, { cacheName, ignoreVary: true });
    if (response) return response;
  }
  return undefined;
}

async function cacheFirst(key, request) {
  return (await matchInShell(key)) || fetch(request);
}

async function respondToAsset(pathname, request) {
  return (
    (await matchInShell(pathname)) ||
    (await matchInAnyShellCache(pathname)) ||
    fetch(request)
  );
}

async function respondToProductImage(request) {
  const stored = await caches.match(request.url, {
    cacheName: IMAGE_CACHE,
    ignoreVary: true,
  });
  return stored || fetch(request);
}

async function respondToNavigation(pathname, request) {
  if (ROUTES.has(pathname)) {
    const cached = await matchInShell(htmlKey(pathname));
    if (cached) return cached;
  }
  try {
    return await fetch(request);
  } catch (error) {
    const fallback = await matchInShell(MANIFEST.fallback);
    if (fallback) return fallback;
    throw error;
  }
}

/** Returns the cache key for a Next.js router request, or null if unknown. */
function routerRequestKey(pathname, headers) {
  const prefetch = headers.get("next-router-prefetch");
  const segment = headers.get("next-router-segment-prefetch");
  if (prefetch === null && segment === null) return rscKey(pathname);
  if (prefetch === "1" && segment) return segmentKey(pathname, segment);
  return null;
}

self.addEventListener("install", (event) => {
  // No skipWaiting() here: a new version must not take over in the middle of a
  // sale. It waits for the cashier to accept it or for all windows to close.
  event.waitUntil(installShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOldShells().then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    if (request.destination === "image") {
      event.respondWith(respondToProductImage(request));
    }
    return;
  }
  const { pathname } = url;

  if (request.mode === "navigate") {
    event.respondWith(respondToNavigation(pathname, request));
    return;
  }

  if (request.headers.get("rsc") === "1") {
    const key = ROUTES.has(pathname)
      ? routerRequestKey(pathname, request.headers)
      : null;
    if (key) event.respondWith(cacheFirst(key, request));
    return;
  }

  if (pathname.startsWith("/_next/static/")) {
    event.respondWith(respondToAsset(pathname, request));
    return;
  }

  if (FILES.has(pathname)) {
    event.respondWith(cacheFirst(pathname, request));
  }
  // Everything else, including any API call, goes straight to the network.
});
