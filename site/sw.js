// Transcend Connect Daily Program: keeps the app opening on weak ship Wi-Fi.
const CACHE = "tc-daily-v4";
const ASSETS = ["./", "index.html", "program.js", "manifest.json", "img/aschaffenburg-s.jpg", "img/aschaffenburg.jpg", "img/bamberg-s.jpg", "img/bamberg.jpg", "img/frankfurt-s.jpg", "img/frankfurt.jpg", "img/nurnberg-s.jpg", "img/nurnberg.jpg", "img/wertheim-s.jpg", "img/wertheim.jpg", "img/wurzburg-s.jpg", "img/wurzburg.jpg", "img/amsterdam-s.jpg", "img/amsterdam.jpg", "img/basel-s.jpg", "img/basel.jpg", "img/cochem-s.jpg", "img/cochem.jpg", "img/cologne-s.jpg", "img/cologne.jpg", "img/icon-180.png", "img/icon-192.png", "img/icon-512.png", "img/logo.png", "img/mark.png", "img/strasbourg-s.jpg", "img/strasbourg.jpg", "img/water.jpg", "fonts/montserrat-latin-400-normal.woff2", "fonts/montserrat-latin-500-normal.woff2", "fonts/montserrat-latin-600-normal.woff2", "fonts/playfair-display-latin-400-italic.woff2", "fonts/playfair-display-latin-400-normal.woff2", "fonts/playfair-display-latin-500-normal.woff2"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  const page = r.mode === "navigate" || r.url.endsWith(".html") || r.url.endsWith("/") || r.url.endsWith("/program.js");
  if (page) // the page and the sailing file: always try the network first so guests see the latest program
    e.respondWith(fetch(r).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); return res; }).catch(() => caches.match(r).then(m => m || caches.match("index.html"))));
  else      // photos, fonts, logo: serve from the phone first
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); return res; })));
});
