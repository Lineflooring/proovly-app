/* Proovly test-build retirement (2026-12-04).
 * This service worker replaces the old app's worker on any device
 * that still has it registered: it deletes every cache the old
 * build created, unregisters itself, and reloads open tabs so the
 * browser fetches the redirect page instead of the cached app. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: "window" });
    clients.forEach((c) => c.navigate(c.url));
  })());
});
