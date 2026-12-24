// Local copy of the whole app for development and tests: the site, the server and a throwaway database.
// Run: node server/dev.mjs   then open http://localhost:8765
import http from "node:http";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NetlifyDB } from "@netlify/database-dev";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new NetlifyDB();
process.env.TC_LOCAL_DB = await db.start();
await db.applyMigrations(path.join(root, "netlify/database/migrations"));
process.env.TC_SETUP_CODE = process.env.TC_SETUP_CODE || "LOCAL-SETUP";
// The local copy lives in the middle of the sailing that comes with the app, so ratings sent here count for it
// (a cruise counts from its start). Set TC_TIME to another moment, or to "now", to change that.
if (process.env.TC_TIME === "now") delete process.env.TC_TIME; else process.env.TC_TIME = process.env.TC_TIME || "2026-12-08T09:00:00+01:00";
const api = (await import("../netlify/functions/api.mjs")).default;
const { asked } = await import("./db.mjs");
const { setClock, shipNow } = await import("./cruises.mjs");
// The local copy cannot reach the weather service, and tests must see the same weather every time. So it gets a stand-in
// that answers the way the service does: every day of the calendar has its own weather, one of six kinds, from deep
// winter to a hot summer day. /__wx?mode=down makes the service unreachable, mode=none makes it answer with nothing.
const { setProvider } = await import("./weather.mjs");
const WX_KINDS = [
  { t: [-4, 0], wind: 9, gust: 18, cloud: 100, cond: h => (h >= 10 ? (h % 3 ? "sleet" : "snow") : "dry"), rain: 0.1, pop: 50 },      // light snow and sleet
  { t: [1, 5], wind: 14, gust: 30, cloud: 95, cond: () => "rain", rain: 0.6, pop: 80 },                                              // a rainy day
  { t: [-2, 3], wind: 6, gust: 12, cloud: 10, cond: () => "dry", rain: 0, pop: 2 },                                                  // cold and sunny
  { t: [6, 11], wind: 34, gust: 60, cloud: 55, cond: h => (h === 15 || h === 16 ? "rain" : "dry"), rain: 0.4, pop: 45 },             // windy, a shower
  { t: [14, 22], wind: 8, gust: 15, cloud: 40, cond: () => "dry", rain: 0, pop: 5 },                                                 // a mild day
  { t: [24, 33], wind: 5, gust: 10, cloud: 5, cond: () => "dry", rain: 0, pop: 0, dew: 24 }];                                        // a hot day
let wxMode = "on";
setProvider(async (lat, lon, date) => {
  if (wxMode === "down") throw new Error("weather service not reachable (stand-in)");
  if (wxMode === "none") return { weather: [] };
  const [y, m, d] = date.split("-").map(Number), k = WX_KINDS[(d + m + Math.round(lat)) % WX_KINDS.length], pad = n => String(n).padStart(2, "0");
  return { weather: Array.from({ length: 24 }, (_, h) => { const warm = Math.max(0, Math.sin((h - 6) / 18 * Math.PI)), c = k.cond(h);
    return { timestamp: `${y}-${pad(m)}-${pad(d)}T${pad(h)}:00:00+01:00`, temperature: Math.round((k.t[0] + (k.t[1] - k.t[0]) * warm) * 10) / 10, wind_speed: k.wind, wind_gust_speed: k.gust,
      cloud_cover: k.cloud, condition: c, precipitation: c === "dry" ? 0 : k.rain, precipitation_probability: c === "dry" ? Math.min(k.pop, 20) : k.pop, dew_point: k.dew ?? k.t[0] - 1 }; }) };
});
// The same for the map: the local copy cannot reach Google or OpenStreetMap. Short links and addresses with "Mainkai" are found, others are not.
const { setFetch } = await import("./place.mjs");
setFetch(async u => { u = String(u); const to = l => new Response(null, { status: 302, headers: { location: l } });
  if (u.startsWith("https://maps.app.goo.gl/")) return u.includes("pin") ? to("https://www.google.com/maps/place/Mainkai+35,+Frankfurt/@50.10,8.60,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d50.1085!4d8.6825") : to("https://maps.google.com/?q=Mainkai+35,+60311+Frankfurt&ftid=0x0");
  if (u.includes("nominatim")) return Response.json(/Mainkai/.test(decodeURIComponent(u)) ? [{ lat: "50.1084321", lon: "8.6823456" }] : []);
  return new Response("", { status: 404 }); });
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const port = +process.env.PORT || 8765;
// The same protection headers the live site sends, read from netlify.toml, so the tests run under the same rules.
const toml = await readFile(path.join(root, "netlify.toml"), "utf8"), SAFE = {};
for (const m of (toml.split('for = "/*"')[1] || "").matchAll(/^\s*([A-Za-z-]+)\s*=\s*"(.*)"\s*$/gm)) if (m[1] !== "Strict-Transport-Security") SAFE[m[1].toLowerCase()] = m[2];

http.createServer(async (rq, rs) => {
  try {
    const url = new URL(rq.url, `http://localhost:${port}`);
    // Only on this local server, for the tests: how many questions the database has been asked so far.
    if (url.pathname === "/__asked") { rs.writeHead(200, { "content-type": "application/json" }); rs.end(JSON.stringify({ n: asked.n })); return; }
    // Only on this local server, for the tests: move the server's clock, so the server and a test phone stand at the same moment.
    // Only on this local server, for the tests: what the stand-in for the weather service does (on, down, none).
    if (url.pathname === "/__wx") { const mode = url.searchParams.get("mode"); if (["on", "down", "none"].includes(mode)) wxMode = mode; rs.writeHead(200, { "content-type": "application/json" }); rs.end(JSON.stringify({ mode: wxMode })); return; }
    if (url.pathname === "/__clock") { const at = url.searchParams.get("at"); if (at && Number.isFinite(Date.parse(at))) setClock(at); rs.writeHead(200, { "content-type": "application/json" }); rs.end(JSON.stringify({ now: shipNow() })); return; }
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/brand/")) {
      const chunks = []; for await (const c of rq) chunks.push(c);
      const res = await api(new Request(url, { method: rq.method, headers: rq.headers, body: ["GET", "HEAD"].includes(rq.method) ? undefined : Buffer.concat(chunks) }), { ip: rq.socket.remoteAddress });
      const headers = {}; res.headers.forEach((v, k) => { headers[k] = v; });
      rs.writeHead(res.status, headers); rs.end(Buffer.from(await res.arrayBuffer())); return;
    }
    // Like Netlify: /client is the page client.html.
    const file = path.join(root, "site", path.normalize(decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname === "/client" ? "/client.html" : url.pathname)));
    if (!file.startsWith(path.join(root, "site"))) { rs.writeHead(403); rs.end(); return; }
    const data = await readFile(file), type = TYPES[path.extname(file)] || "application/octet-stream";
    /* Netlify sends text files compressed. The local server does the same, so loading times measured here are honest. */
    const zip = /html|javascript|css|json/.test(type) && /\bgzip\b/.test(rq.headers["accept-encoding"] || "");
    rs.writeHead(200, { ...SAFE, "content-type": type, "cache-control": "no-store", ...(zip ? { "content-encoding": "gzip" } : {}) }); rs.end(zip ? gzipSync(data) : data);
  } catch (e) {
    // Like Netlify: an address that does not exist gets site/404.html, which sends the guest to the daily program.
    if (e.code !== "ENOENT" && e.code !== "EISDIR") { rs.writeHead(500); rs.end(); return; }
    const page = await readFile(path.join(root, "site", "404.html")).catch(() => null);
    rs.writeHead(404, page ? { ...SAFE, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } : {}); rs.end(page || undefined);
  }
}).listen(port, () => console.log(`Local app on http://localhost:${port}  (setup code: ${process.env.TC_SETUP_CODE})`));
