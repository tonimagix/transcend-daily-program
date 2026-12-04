// The offline helper, run outside a browser: what it answers when the network is slow, down, or fine.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../site/sw.js"), "utf8");
let pass = 0, fail = 0; const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (c ? "" : " | " + x)); };
const res = (body, okk = true) => ({ ok: okk, type: "basic", body, clone() { return res(body, okk); } });
function world({ cached = {}, net }) {
  const handlers = {}, store = new Map(Object.entries(cached)), puts = [];
  const keyOf = r => typeof r === "string" ? (r.startsWith("http") ? new URL(r).pathname.slice(1) : r) : new URL(r.url).pathname.slice(1) + (r._search || "");
  const caches = { open: async () => ({ addAll: async () => {}, put: async (r, v) => { puts.push(keyOf(r)); store.set(keyOf(r), v); } }), keys: async () => [], delete: async () => true,
    match: async (r, o) => { let k = keyOf(r); if (o && o.ignoreSearch) k = k.split("?")[0]; return store.get(k) || store.get(k === "" ? "./" : k); } };
  const ctx = { self: { addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting() {}, clients: { claim() {} } }, caches, location: { origin: "https://app.test" }, URL, Promise, setTimeout, clearTimeout, fetch: r => net(r) };
  vm.createContext(ctx); vm.runInContext(src.replace("const WAIT = 3500", "const WAIT = 300"), ctx);
  return { ask(path, mode = "no-cors") { let out; const waits = []; const req = { url: "https://app.test/" + path, method: "GET", mode };
      handlers.fetch({ request: req, respondWith: p => { out = Promise.resolve(p); }, waitUntil: p => waits.push(p) }); return { out, waits }; }, puts };
}
const later = (ms, v, bad) => new Promise((y, n) => setTimeout(() => bad ? n(new TypeError("offline")) : y(v), ms));
const t0 = () => Date.now();
{ // network answers quickly: the fresh page is used and saved
  const w = world({ cached: { "index.html": res("old page") }, net: () => later(20, res("new page")) }); const s = t0(), r = await w.ask("index.html", "navigate").out;
  ok("fast network: the fresh page is shown", r.body === "new page" && t0() - s < 250); await later(30); ok("fast network: the fresh page is saved for later", w.puts.includes("index.html")); }
{ // network hangs: the saved page is shown after the wait, the fresh one is still saved when it arrives
  const w = world({ cached: { "index.html": res("old page") }, net: () => later(900, res("new page")) }); const s = t0(), a = w.ask("index.html", "navigate"), r = await a.out, took = t0() - s;
  ok("hanging network: the saved page is shown after the short wait", r.body === "old page" && took >= 280 && took < 700, took); await Promise.all(a.waits); await later(20); ok("hanging network: the fresh page is saved when it finally arrives", w.puts.includes("index.html")); }
{ // network hangs and nothing is saved: keep waiting for the network
  const w = world({ net: () => later(700, res("new page")) }); const r = await w.ask("index.html", "navigate").out; ok("hanging network, nothing saved: waits for the real page", r.body === "new page"); }
{ // no network: saved page
  const w = world({ cached: { "index.html": res("old page") }, net: () => later(10, null, true) }); const r = await w.ask("", "navigate").out; ok("no network: the saved page opens", r.body === "old page"); }
{ // no network, address from the home screen icon
  const w = world({ cached: { "./": res("root page") }, net: () => later(10, null, true) }); const a = w.ask("", "navigate"); a.out; const req = await a.out; ok("no network: the home screen address opens the saved page", !!req && /page/.test(req.body)); }
{ // no network, a code file that is not saved: an error, never the page
  const w = world({ cached: { "index.html": res("old page") }, net: () => later(10, null, true) }); let r; try { r = await w.ask("crew.js").out; } catch (e) { r = "error"; } ok("no network: a missing code file fails cleanly", r === "error", r && r.body); }
{ // no network, a saved code file
  const w = world({ cached: { "program.js": res("saved program") }, net: () => later(10, null, true) }); const r = await w.ask("program.js").out; ok("no network: the saved sailing file is used", r.body === "saved program"); }
{ // photo: from the phone first, no network call
  let calls = 0; const w = world({ cached: { "img/frankfurt.jpg": res("photo") }, net: () => { calls++; return later(10, res("net photo")); } }); const r = await w.ask("img/frankfurt.jpg").out; ok("photo: from the phone, no network", r.body === "photo" && calls === 0); }
{ // photo not saved yet: fetched and saved
  const w = world({ net: () => later(10, res("net photo")) }); const r = await w.ask("img/bamberg.jpg").out; await later(20); ok("photo: fetched once, then kept", r.body === "net photo" && w.puts.includes("img/bamberg.jpg")); }
{ // a server error page is passed on but never saved over a good copy
  const w = world({ cached: { "program.js": res("saved program") }, net: () => later(10, res("error page", false)) }); const r = await w.ask("program.js").out; await later(20); ok("server error: not saved over the good copy", r.body === "error page" && !w.puts.includes("program.js")); }
{ // the server is never answered from the phone
  const w = world({ net: () => later(10, res("x")) }); const a = w.ask("api/program"); ok("server calls are never answered from the phone", a.out === undefined); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
