// Transcend Connect Daily Program: keeps the app opening on weak ship Wi-Fi.
const CACHE = "tc-daily-v23";
// What the first screen needs. These are saved together when the app is first opened. They are small, so this works on weak Wi-Fi too.
const CORE = ["./", "index.html", "program.js", "ports.js", "legal.js", "manifest.json", "img/logo.png", "img/mark.png", "img/water.jpg", "img/icon-180.png", "img/icon-192.png",
  "fonts/gelasio-400.woff2", "fonts/gelasio-400-italic.woff2", "fonts/carlito-400.woff2", "fonts/figures.woff2", "fonts/figures-italic.woff2"];
// The city photos are saved one by one as the app shows them. A photo that fails on weak Wi-Fi does not stop the rest from being saved.
const WAIT = 3500;   // how long a page may wait for the network before the saved copy is shown instead

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const keep = (r, res) => { if (res && res.ok && res.type === "basic"){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)).catch(() => {}); } return res; };

self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  // The server (/api/) is never answered from the phone's memory: logins, ratings and the newest program must always be live.
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/.netlify/")) return;
  const page = r.mode === "navigate", fresh = page || u.pathname.endsWith("/") || /\.(html|js|css|json)$/.test(u.pathname);
  if (!fresh){   // photos, fonts, logo: from the phone first
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => keep(r, res))));
    return;
  }
  // The page, the sailing file and the app code: the network first, so everyone gets the latest.
  // On weak Wi-Fi the network may not answer for a long time. After a few seconds the saved copy is shown, and the fresh one is saved for next time.
  // The client survey (client.html) is a page of its own: when it cannot be reached, the daily program must not open in its place.
  const own = /^\/client(\.html)?$/.test(u.pathname), saved = () => caches.match(r, {ignoreSearch: page && !own}).then(m => m || (page && !own ? caches.match("index.html") : undefined));
  const net = fetch(r).then(res => keep(r, res));
  e.respondWith(new Promise((done, fail) => {
    let over = false; const end = v => { if (!over){ over = true; clearTimeout(timer); done(v); } };
    const timer = setTimeout(() => saved().then(m => { if (m) end(m); }), WAIT);
    net.then(end, err => saved().then(m => { if (m) end(m); else if (!over){ over = true; clearTimeout(timer); fail(err); } }));
  }));
  e.waitUntil(net.catch(() => {}));
});
