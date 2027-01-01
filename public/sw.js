// SoloTrackr offline / slow-network service worker.
//
// Goal: the app always opens with its full layout. With no connection, or one
// too slow to answer in time, screens and market data come from the last copy
// this device saw, and refresh in the background once the network answers.
//
//   /_next/static, icons, fonts  cache first (file names are content-hashed)
//   pages + RSC navigations      network first, saved copy after a short wait
//   GET /api/* market data       network first, saved copy after a short wait
//   auth, writes, other origins  never touched
//
// Bump VERSION to drop every saved copy on the next visit.

const VERSION = "v2";
const STATIC = `st-static-${VERSION}`;
const PAGES = `st-pages-${VERSION}`;
const DATA = `st-data-${VERSION}`;
const KEEP = [STATIC, PAGES, DATA];

// How long to wait for the network before showing the saved copy. The network
// request keeps going and updates the cache when it lands.
const PAGE_WAIT_MS = 3000;
const DATA_WAIT_MS = 3500;

self.addEventListener("install", (event) => {
    self.skipWaiting();
    // The home screen is the fallback for screens never opened on this device.
    event.waitUntil(caches.open(PAGES).then((c) => c.add(new Request("/", { credentials: "include" }))).catch(() => {}));
});

self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter((n) => n.startsWith("st-") && !KEEP.includes(n)).map((n) => caches.delete(n)));
        await self.clients.claim();
    })());
});

self.addEventListener("message", (event) => {
    const msg = event.data || {};
    // Sign-out: forget this account's screens and data.
    if (msg.type === "clear-data") event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(DATA)]));
    // The first visit loads its scripts before this worker controls the page,
    // so the page sends what it loaded; save it now or offline starts break.
    if (msg.type === "cache-urls" && Array.isArray(msg.urls)) event.waitUntil(saveLoaded(msg.urls, msg.page));
});

async function saveLoaded(urls, page) {
    const stat = await caches.open(STATIC);
    await Promise.all(urls.map(async (u) => {
        try {
            const url = new URL(u, self.location.origin);
            if (url.origin !== self.location.origin || !url.pathname.startsWith("/_next/static/")) return;
            if (await stat.match(url.href)) return;
            const res = await fetch(url.href);
            if (res.ok) await stat.put(url.href, res);
        } catch { /* offline: next visit */ }
    }));
    if (page) {
        try {
            const pages = await caches.open(PAGES);
            if (!(await pages.match(page, { ignoreVary: true }))) {
                const res = await fetch(page, { credentials: "include" });
                if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) await pages.put(page, res);
            }
        } catch { /* offline */ }
    }
}

const NEVER = /^\/api\/(auth|dev|admin)\b/;

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    const path = url.pathname;

    if (path.startsWith("/_next/static/") || path.startsWith("/icons/") || /\.(?:woff2?|png|svg|ico|webmanifest)$/.test(path)) {
        event.respondWith(cacheFirst(req));
        return;
    }
    if (path.startsWith("/api/")) {
        if (NEVER.test(path)) return;
        event.respondWith(networkFirst(req, DATA, DATA_WAIT_MS, event));
        return;
    }
    if (path.startsWith("/_next/")) return;   // HMR, image optimiser, etc.
    if (req.mode === "navigate" || req.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
        event.respondWith(page(req, event));
    }
});

async function cacheFirst(req) {
    const cache = await caches.open(STATIC);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
}

/**
 * Network, but never wait longer than `waitMs` when a saved copy exists. With
 * nothing saved, wait for the network however long it takes.
 */
async function networkFirst(req, cacheName, waitMs, event) {
    const cache = await caches.open(cacheName);
    const saved = await cache.match(req, { ignoreVary: true });
    const net = fetch(req).then((res) => {
        if (res.ok) {
            const copy = res.clone();
            event.waitUntil(cache.put(req, copy).catch(() => {}));
        }
        return res;
    });
    event.waitUntil(net.catch(() => {}));

    if (!saved) return net;
    const timer = new Promise((r) => setTimeout(() => r(null), waitMs));
    try {
        const res = await Promise.race([net, timer]);
        if (res && res.status < 500) return res;
    } catch { /* offline */ }
    event.waitUntil(tellClients());
    return stamp(saved);
}

async function page(req, event) {
    const isRsc = req.headers.get("RSC") === "1" || new URL(req.url).searchParams.has("_rsc");
    try {
        return await networkFirst(req, PAGES, PAGE_WAIT_MS, event);
    } catch {
        // Never opened this screen here and no network: open the home screen
        // rather than an error page. (RSC fetches fail so the router does a
        // full navigation, which lands here as a page request.)
        if (isRsc) return Response.error();
        const home = await (await caches.open(PAGES)).match("/", { ignoreVary: true });
        if (home) return Response.redirect("/", 302);
        return new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
}

// Let open screens know they are showing saved data (see OfflineBanner).
async function tellClients() {
    const list = await self.clients.matchAll({ type: "window" });
    list.forEach((c) => c.postMessage({ type: "served-cache", at: Date.now() }));
}

// Mark a saved answer so the app can say it is showing saved data.
function stamp(res) {
    const headers = new Headers(res.headers);
    headers.set("X-From-Cache", "1");
    return res.blob().then((body) => new Response(body, { status: res.status, statusText: res.statusText, headers }));
}

const OFFLINE_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SoloTrackr</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#050505;color:#e4e4e7;text-align:center}
button{margin-top:18px;min-height:48px;padding:0 28px;border:0;border-radius:14px;background:#4f46e5;color:#fff;font-weight:700}</style></head>
<body><div><h1 style="font-size:18px">You're offline</h1><p style="color:#a1a1aa">SoloTrackr opens once you're back online.</p>
<button onclick="location.reload()">Try again</button></div><script>addEventListener("online",()=>location.reload())</script></body></html>`;
