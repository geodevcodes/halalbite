/**
 * Development service worker. next.config.ts serves it as /sw.js during
 * `next dev` only.
 *
 * If you ran a production build on this port, its worker would keep serving
 * the old build during `next dev`. This one removes it and then itself. Like
 * the production worker, it leaves IndexedDB alone.
 */
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("halalbite-shell-"))
          .map((name) => caches.delete(name)),
      );
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: "window" });
      await Promise.all(windows.map((client) => client.navigate(client.url)));
    })(),
  );
});
