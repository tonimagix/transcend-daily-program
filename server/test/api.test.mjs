// End to end checks of the server: every access level, every rule. Runs against a throwaway local database.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NetlifyDB } from "@netlify/database-dev";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const db = new NetlifyDB();
process.env.TC_LOCAL_DB = await db.start();
await db.applyMigrations(path.join(root, "netlify/database/migrations"));
process.env.TC_SETUP_CODE = "SETUP-123";
const api = (await import("../../netlify/functions/api.mjs")).default;
test.after(async () => { const { q } = await import("../db.mjs"); await db.stop().catch(() => {}); setTimeout(() => process.exit(0), 50); });

// A tiny browser: remembers its cookie, sends the header the app sends.
const browser = () => { let cookie = ""; return async (method, p, data, opt = {}) => {
  const headers = { "content-type": "application/json", ...(opt.noHeader ? {} : { "x-tc": "1" }), ...(cookie ? { cookie } : {}), ...(opt.origin ? { origin: opt.origin } : {}) };
  const res = await api(new Request("https://app.test/api/" + p, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) }), { ip: opt.ip || "10.0.0.1" });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0].endsWith("=") ? "" : sc.split(";")[0];
  return { status: res.status, body: await res.json(), headers: res.headers };
}; };
const program = (title = "Test sailing") => ({ sid: "2026-12-05-test", title, start: "2026-12-05", guests: 50, days: [{ port: "Frankfurt", country: "Germany", img: "", arrive: "", aboard: "", depart: "23:59", note: "Hello", events: [{ id: "a", t: "12:00", e: "14:00", title: "Lunch", venue: "The Restaurant", cat: "dining", note: "" }] }] });
const guest = browser(), boss = browser(), ship = browser(), exec = browser(), exec2 = browser();
let shipCode, execCode, shipId;

test("guests can read the program and nothing else", async () => {
  assert.deepEqual((await guest("GET", "program")).body, { ver: 0, program: null, build: "" });
  // the live version travels with the program, so open apps can tell when a newer one is out
  const live = await api(new Request("https://app.test/api/program"), { deploy: { id: "deploy-123" } });
  assert.equal((await live.json()).build, "deploy-123");
  for (const p of ["me", "workspace", "feedback", "users", "sailings"]) assert.equal((await guest("GET", p)).status, 401, p);
  assert.equal((await guest("PUT", "program", { program: program(), base: 0 })).status, 401);
});
test("changes need the app header and the right origin", async () => {
  assert.equal((await guest("POST", "feedback", { rating: 5 }, { noHeader: true })).status, 403);
  assert.equal((await guest("POST", "feedback", { rating: 5 }, { origin: "https://evil.example" })).status, 403);
});
test("first management account: needs the setup code, works once", async () => {
  assert.equal((await boss("GET", "setup")).body.needed, true);
  assert.equal((await boss("POST", "setup", { code: "wrong", email: "a@b.co", name: "A", password: "longenough1" })).status, 403);
  assert.equal((await boss("POST", "setup", { code: "SETUP-123", email: "a@b.co", name: "A", password: "short" })).status, 400);
  const r = await boss("POST", "setup", { code: "SETUP-123", email: "Boss@Ship.co", name: "Antonio", password: "first-password-1" });
  assert.equal(r.status, 201); assert.equal(r.body.user.role, "admin"); assert.equal(r.body.user.email, "boss@ship.co");
  assert.match(r.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await browser()("POST", "setup", { code: "SETUP-123", email: "x@y.co", name: "X", password: "another-pass-1" })).status, 409);
  assert.equal((await boss("GET", "setup")).body.needed, false);
});
test("management adds people and gets a one-time code for each", async () => {
  assert.equal((await boss("POST", "users", { name: "", email: "s@ship.co", role: "ship" })).status, 400);
  assert.equal((await boss("POST", "users", { name: "S", email: "nope", role: "ship" })).status, 400);
  assert.equal((await boss("POST", "users", { name: "S", email: "s@ship.co", role: "captain" })).status, 400);
  const a = await boss("POST", "users", { name: "Simona", email: "simona@ship.co", role: "ship" }); assert.equal(a.status, 201); shipCode = a.body.code; assert.match(shipCode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  shipId = a.body.users.find(u => u.email === "simona@ship.co").id;
  const b = await boss("POST", "users", { name: "Kim", email: "kim@hq.co", role: "executive" }); execCode = b.body.code;
  assert.equal((await boss("POST", "users", { name: "Dup", email: "simona@ship.co", role: "ship" })).status, 409);
  assert.equal(b.body.users.length, 3); assert.ok(!JSON.stringify(b.body.users).includes("scrypt"));
});
test("sign in: wrong password fails, the given code must be changed first", async () => {
  assert.equal((await ship("POST", "login", { email: "simona@ship.co", password: "nope" })).status, 401);
  assert.equal((await ship("POST", "login", { email: "ghost@ship.co", password: "nope" })).body.error, "That email or password is not right.");
  const r = await ship("POST", "login", { email: "SIMONA@ship.co", password: shipCode }); assert.equal(r.status, 200); assert.equal(r.body.user.mustChange, true);
  const blocked = await ship("GET", "workspace"); assert.equal(blocked.status, 403); assert.equal(blocked.body.mustChange, true);
  assert.equal((await ship("POST", "password", { current: "wrong", next: "my-own-password" })).status, 403);
  assert.equal((await ship("POST", "password", { current: shipCode, next: "short" })).status, 400);
  assert.equal((await ship("POST", "password", { current: shipCode, next: shipCode })).status, 400);
  assert.equal((await ship("POST", "password", { current: shipCode, next: "my-own-password" })).body.user.mustChange, false);
  assert.equal((await ship("GET", "workspace")).status, 200);
  assert.equal((await browser()("POST", "login", { email: "simona@ship.co", password: shipCode })).status, 401);   // the old code is dead
  await exec("POST", "login", { email: "kim@hq.co", password: execCode }); await exec("POST", "password", { current: execCode, next: "kims-password-9" });
});
test("guessing is slowed down", async () => {
  const b = browser(); for (let i = 0; i < 8; i++) await b("POST", "login", { email: "kim@hq.co", password: "x" + i }, { ip: "9.9.9.9" });
  assert.equal((await b("POST", "login", { email: "kim@hq.co", password: "kims-password-9" }, { ip: "9.9.9.9" })).status, 429);
});
test("ship team: shared draft, publish with conflict check", async () => {
  const w = await ship("GET", "workspace"); assert.equal(w.body.ver, 0); assert.equal(w.body.draft.ver, 0);
  const d1 = await ship("PUT", "draft", { draft: program("Draft one"), ver: 0 }); assert.equal(d1.body.ver, 1);
  assert.equal((await boss("PUT", "draft", { draft: program("Late"), ver: 0 })).status, 409);                     // someone else was faster
  assert.equal((await boss("GET", "workspace")).body.draft.by, "Simona");
  assert.equal((await ship("PUT", "program", { program: { days: [{ port: "", events: [] }] }, base: 0 })).status, 400);
  const pub = await ship("PUT", "program", { program: program("Live one"), base: 0, summary: "First publish" }); assert.equal(pub.status, 200); assert.equal(pub.body.ver, 1); assert.equal(pub.body.publishedBy, "Simona");
  const stale = await boss("PUT", "program", { program: program("Stale"), base: 0 }); assert.equal(stale.status, 409); assert.equal(stale.body.by, "Simona");
  assert.equal((await boss("PUT", "program", { program: program("Live two"), base: 1 })).body.ver, 2);
  const g = await guest("GET", "program"); assert.equal(g.body.program.title, "Live two"); assert.equal(g.body.ver, 2); assert.match(g.headers.get("netlify-cdn-cache-control"), /max-age=30/);
  const after = await ship("GET", "workspace"); assert.equal(after.body.draft.draft, null); assert.equal(after.body.publishedBy, "Antonio");
  assert.ok(after.body.activity.some(a => a.kind === "published" && a.actor === "Simona" && a.detail === "First publish"));
});
test("executive: reads KPIs, cannot change anything", async () => {
  assert.equal((await exec("PUT", "program", { program: program(), base: 2 })).status, 403);
  assert.equal((await exec("PUT", "draft", { draft: program(), ver: 2 })).status, 403);
  assert.equal((await exec("GET", "users")).status, 403);
  assert.equal((await exec("GET", "feedback")).status, 200);
  assert.equal((await exec("GET", "sailings")).status, 200);
  assert.equal((await exec("GET", "workspace")).body.draft.draft, null);
  assert.equal((await ship("GET", "users")).status, 403);
  assert.equal((await ship("POST", "users", { name: "X", email: "x@y.co", role: "management" })).status, 403);
});
test("feedback: guests send it, the team reads it and follows up", async () => {
  assert.equal((await guest("POST", "feedback", { rating: 9 })).status, 400);
  assert.equal((await guest("POST", "feedback", { rating: 0 })).status, 400);
  for (const [rating, topic, text] of [[5, "Food and dining", "Lovely"], [2, "Stateroom and cleanliness", "Room not ready"], [4, "Entertainment", ""]])
    assert.equal((await guest("POST", "feedback", { rating, topic, text, day: 1, port: "Frankfurt", sid: "2026-12-05-test" })).status, 201);
  assert.equal((await guest("POST", "feedback", { kind: "recommend", rating: 10, sid: "2026-12-05-test" })).status, 201);
  assert.equal((await guest("POST", "feedback", { kind: "recommend", rating: 3, sid: "2026-12-05-test" })).status, 201);
  const list = (await exec("GET", "feedback")).body; assert.equal(list.feedback.length, 5); assert.equal(list.sid, "2026-12-05-test");
  const low = list.feedback.find(f => f.rating === 2 && f.kind === "rating");
  assert.equal((await exec("PATCH", "feedback/" + low.id, { note: "x" })).status, 403);
  assert.equal((await ship("GET", "workspace")).body.openFollowUps, 1);
  const done = await ship("PATCH", "feedback/" + low.id, { note: "Spoke with the guest, room serviced" }); assert.equal(done.body.feedback.handledBy, "Simona"); assert.ok(done.body.feedback.handledAt);
  assert.equal((await ship("GET", "workspace")).body.openFollowUps, 0);
  const s = (await exec("GET", "sailings")).body.sailings[0]; assert.equal(s.n, 3); assert.equal(s.happy, 2); assert.equal(s.low, 1); assert.equal(s.rn, 2); assert.equal(s.promoters, 1); assert.equal(s.detractors, 1); assert.equal(s.title, "Live two"); assert.equal(s.guests, 50);
  const flood = browser(); let last; for (let i = 0; i < 301; i++) last = await flood("POST", "feedback", { rating: 5, sid: "x" }, { ip: "7.7.7.7" }); assert.equal(last.status, 429);
});
test("management: change level, reset password, remove access", async () => {
  assert.equal((await boss("PATCH", "users/" + shipId, { role: "management" })).body.users.find(u => u.id === shipId).role, "management");
  assert.equal((await ship("GET", "users")).status, 200);                                                         // applies at once
  await boss("PATCH", "users/" + shipId, { role: "ship" }); assert.equal((await ship("GET", "users")).status, 403);
  const me = (await boss("GET", "me")).body.user.id;
  assert.equal((await boss("PATCH", "users/" + me, { role: "ship" })).status, 400);                               // cannot lock yourself out
  assert.equal((await boss("PATCH", "users/" + me, { active: false })).status, 400);
  const r = await boss("PATCH", "users/" + shipId, { reset: true }); assert.match(r.body.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await ship("GET", "me")).status, 401);                                                            // signed out everywhere
  assert.equal((await ship("POST", "login", { email: "simona@ship.co", password: "my-own-password" })).status, 401);
  assert.equal((await ship("POST", "login", { email: "simona@ship.co", password: r.body.code })).body.user.mustChange, true);
  await boss("PATCH", "users/" + shipId, { active: false });
  assert.equal((await ship("GET", "me")).status, 401);
  assert.equal((await ship("POST", "login", { email: "simona@ship.co", password: r.body.code })).status, 401);
});
test("admin level: only an admin gives it, and one admin always remains", async () => {
  const mgr = browser(), a = await boss("POST", "users", { name: "Carmen", email: "carmen@hq.co", role: "management" });
  await mgr("POST", "login", { email: "carmen@hq.co", password: a.body.code }); await mgr("POST", "password", { current: a.body.code, next: "carmens-password-1" });
  const me = (await boss("GET", "me")).body.user.id, cid = a.body.users.find(u => u.email === "carmen@hq.co").id;
  assert.equal((await mgr("GET", "users")).status, 200);                                                          // management still runs the team
  assert.equal((await mgr("POST", "users", { name: "X", email: "x2@hq.co", role: "admin" })).status, 403);        // but cannot hand out admin
  assert.equal((await mgr("PATCH", "users/" + me, { role: "ship" })).status, 403);                                // nor touch the admin
  assert.equal((await mgr("PATCH", "users/" + me, { reset: true })).status, 403);
  assert.equal((await mgr("GET", "insights")).status, 403);
  assert.equal((await boss("PATCH", "users/" + me, { role: "management" })).status, 400);                         // the only admin stays admin
  assert.equal((await boss("PATCH", "users/" + cid, { role: "admin" })).body.users.find(u => u.id === cid).role, "admin");
  assert.equal((await mgr("GET", "insights")).status, 200);
});
test("usage counts: sent without a login, read by the admin only", async () => {
  const send = (dev, events, extra = {}) => api(new Request("https://app.test/api/track", { method: "POST", headers: { origin: "https://app.test", "content-type": "text/plain" }, body: JSON.stringify({ sid: "2026-12-05-test", dev, form: "phone", app: false, events, ...extra }) }), { ip: "10.0.0.9" });
  assert.equal((await send("dev-a", [{ k: "open", d: "2026-12-05", h: 9 }, { k: "tab", n: "health", d: "2026-12-05", h: 9 }, { k: "event", n: "Lunch", r: "a", d: "2026-12-05", h: 12 }, { k: "yhc", n: "open", d: "2026-12-05", h: 9 }, { k: "city", n: "Bamberg", r: "6", d: "2026-12-05", h: 9 }, { k: "hack", n: "x" }])).status, 201);
  assert.equal((await send("dev-b", [{ k: "open", d: "2026-12-06", h: 18 }, { k: "event", n: "Lunch", r: "a", d: "2026-12-06", h: 18 }, { k: "install", n: "shown", d: "2026-12-06", h: 18 }], { app: true, form: "laptop" })).status, 201);
  assert.equal((await api(new Request("https://app.test/api/track", { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" }), {})).status, 403);
  assert.equal((await exec2("GET", "insights")).status, 401);
  const r = (await boss("GET", "insights?sid=2026-12-05-test")).body;
  assert.equal(r.totals.opens, 2); assert.equal(r.totals.devices, 2); assert.equal(r.totals.installed, 1); assert.equal(r.totals.yhc, 1); assert.equal(r.totals.total, 8);
  assert.deepEqual(r.cities, [{ name: "Bamberg", n: 1, devices: 1 }]);
  assert.deepEqual(r.events[0], { name: "Lunch", n: 2, devices: 2 }); assert.equal(r.days.length, 2); assert.equal(r.tabs[0].name, "health"); assert.equal(r.install.shown, 1); assert.equal(r.forms.laptop, 1);
});
test("sign out ends the session", async () => {
  assert.equal((await exec("POST", "logout")).status, 200); assert.equal((await exec("GET", "me")).status, 401);
});
