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
    if (url.pathname === "/__clock") { const at = url.searchParams.get("at"); if (at && Number.isFinite(Date.parse(at))) setClock(at); rs.writeHead(200, { "content-type": "application/json" }); rs.end(JSON.stringify({ now: shipNow() })); return; }
    if (url.pathname.startsWith("/api/")) {
      const chunks = []; for await (const c of rq) chunks.push(c);
      const res = await api(new Request(url, { method: rq.method, headers: rq.headers, body: ["GET", "HEAD"].includes(rq.method) ? undefined : Buffer.concat(chunks) }), { ip: rq.socket.remoteAddress });
      const headers = {}; res.headers.forEach((v, k) => { headers[k] = v; });
      rs.writeHead(res.status, headers); rs.end(Buffer.from(await res.arrayBuffer())); return;
    }
    const file = path.join(root, "site", path.normalize(decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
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
