// Local copy of the whole app for development and tests: the site, the server and a throwaway database.
// Run: node server/dev.mjs   then open http://localhost:8765
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NetlifyDB } from "@netlify/database-dev";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new NetlifyDB();
process.env.TC_LOCAL_DB = await db.start();
await db.applyMigrations(path.join(root, "netlify/database/migrations"));
process.env.TC_SETUP_CODE = process.env.TC_SETUP_CODE || "LOCAL-SETUP";
const api = (await import("../netlify/functions/api.mjs")).default;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const port = +process.env.PORT || 8765;

http.createServer(async (rq, rs) => {
  try {
    const url = new URL(rq.url, `http://localhost:${port}`);
    if (url.pathname.startsWith("/api/")) {
      const chunks = []; for await (const c of rq) chunks.push(c);
      const res = await api(new Request(url, { method: rq.method, headers: rq.headers, body: ["GET", "HEAD"].includes(rq.method) ? undefined : Buffer.concat(chunks) }), { ip: rq.socket.remoteAddress });
      const headers = {}; res.headers.forEach((v, k) => { headers[k] = v; });
      rs.writeHead(res.status, headers); rs.end(Buffer.from(await res.arrayBuffer())); return;
    }
    const file = path.join(root, "site", path.normalize(decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
    if (!file.startsWith(path.join(root, "site"))) { rs.writeHead(403); rs.end(); return; }
    const data = await readFile(file);
    rs.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" }); rs.end(data);
  } catch (e) {
    // Like Netlify: an address that does not exist gets site/404.html, which sends the guest to the daily program.
    if (e.code !== "ENOENT" && e.code !== "EISDIR") { rs.writeHead(500); rs.end(); return; }
    const page = await readFile(path.join(root, "site", "404.html")).catch(() => null);
    rs.writeHead(404, page ? { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } : {}); rs.end(page || undefined);
  }
}).listen(port, () => console.log(`Local app on http://localhost:${port}  (setup code: ${process.env.TC_SETUP_CODE})`));
