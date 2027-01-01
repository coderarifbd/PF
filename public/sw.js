// Minimal PWA Service Worker for আমার হিসাব
// Privacy rule: NEVER cache authenticated HTML pages, API responses, or receipts.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", () => {
  // Always use network so user-private financial data is never cached in SW.
});
