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

// Everything goes to the network, so private financial data is never cached.
// The one exception is text shared from another app (such as a wallet SMS): it is
// handled here and passed on after "#", so it never reaches the server.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "POST" ||
    url.origin !== self.location.origin ||
    url.pathname !== "/share"
  ) {
    return;
  }
  event.respondWith(
    event.request
      .formData()
      .then((data) => String(data.get("text") || data.get("title") || ""))
      .catch(() => "")
      .then((text) =>
        Response.redirect(
          text
            ? `/transactions/new#text=${encodeURIComponent(text.slice(0, 1000))}`
            : "/transactions/new",
          303,
        ),
      ),
  );
});

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // Show the plain title below
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "আমার হিসাব", {
      body: message.body || "",
      icon: "/icons/icon-192.png",
      tag: "pf-reminder",
      data: { url: message.url || "/dashboard" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((tabs) =>
        tabs[0]
          ? tabs[0].focus().then((tab) => tab.navigate(url))
          : self.clients.openWindow(url),
      ),
  );
});
