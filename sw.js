// Offline support. Keeps a saved copy of the site so it opens without signal.
// Bump VERSION together with the ?v= numbers in index.html on every deploy.
// This file never touches localStorage, so student progress is always kept.
const VERSION = 59;
const CACHE = "quiz-v" + VERSION;
const FONTS = "quiz-fonts";
const SHELL = ["./", "manifest.webmanifest", "favicon-192.png", "icon-512.png", "ongoing-dev.png?v=59"];

// Save the page plus every file it loads with ?v= (app, styles, icons and all subject files),
// read straight from index.html so new subjects are picked up without editing this file.
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch("./", { cache: "reload" });
    const html = await page.clone().text();
    const files = [...html.matchAll(/(?:src|href)="([^"#:]+\?v=\d+)"/g)].map((m) => m[1]);
    await cache.put("./", page);
    await cache.addAll([...new Set([...SHELL.slice(1), ...files])].map((u) => new Request(u, { cache: "reload" })));
  })());
  // Don't take over right away: the page shows "New questions available" and the student taps to switch.
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("quiz-v") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => { if (e.data === "skipWaiting") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Google Fonts: use the saved copy, refresh it in the background.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(staleWhileRevalidate(req, FONTS));
    return;
  }
  if (url.origin !== location.origin) return;

  // The page itself: always try the network first so new versions (new ?v= files) come through.
  if (req.mode === "navigate" || url.pathname.endsWith("/index.html") || url.pathname.endsWith(".webmanifest")) {
    e.respondWith(networkFirst(req));
    return;
  }
  // Versioned files (?v=N) never change, so the saved copy is safe; a new version has a new URL.
  if (url.searchParams.has("v")) {
    e.respondWith(cacheFirst(req));
    return;
  }
  e.respondWith(staleWhileRevalidate(req, CACHE));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok) cache.put(req.mode === "navigate" ? "./" : req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match("./")) || Response.error();
  }
}

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  const net = fetch(req).then((res) => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}
