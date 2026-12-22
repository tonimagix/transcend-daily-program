// Several ships, and the brand of a client. Every rule the server keeps, against a throwaway local database.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { NetlifyDB } from "@netlify/database-dev";
import "../../site/brand.js";
const L = globalThis.TC_LOOK, root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

/* ---------- the colors: plain arithmetic, no server ---------- */
test("whatever colors a client has, the text can be read", () => {
  let n = 0; const h = v => v.toString(16).padStart(2, "0");
  for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) for (const other of ["#F8E092", "#FFFFFF", "#000000", "#00FF66", "#FF0000"]) for (const [main, accent] of [[`#${h(r)}${h(g)}${h(b)}`, other], [other, `#${h(r)}${h(g)}${h(b)}`]]) {
    const s = L.safe({ main, accent }); n++; assert.ok(L.contrast("#FFFFFF", s.main) >= 7 && L.contrast(s.main, s.accent) >= 5.5 && L.contrast("#FFFFFF", s.em) >= 5, `${main} ${accent} became ${JSON.stringify(s)}`); }
  assert.equal(n, 2160);
});
test("the Transcend colors are already fine and stay exactly as they are", () => { const s = L.safe({ main: "#081A3D", accent: "#F8E092" }); assert.deepEqual([s.main, s.accent], ["#081A3D", "#F8E092"]); });
test("a logo gives its colors, at least three ways to wear them, and a header it can be seen on", () => {
  const px = (list, n = 1000) => new Uint8ClampedArray(list.flatMap(([c, share]) => Array(Math.round(n * share)).fill(c).flat()));
  for (const logo of [[[[14, 110, 110, 255], 1]], [[[91, 42, 134, 255], .7], [[242, 183, 5, 255], .3]], [[[255, 214, 0, 255], 1]], [[[179, 18, 43, 255], .8], [[255, 255, 255, 255], .2]]]) {
    const cols = L.extract(px(logo)), p = L.palettes(cols); assert.ok(p.length >= 3 && p.length <= 4, JSON.stringify(p)); assert.equal(new Set(p.map(x => x.main + x.accent)).size, p.length); for (const x of p) assert.ok(L.HEADS.includes(L.head(cols, x))); }
  assert.deepEqual(L.palettes(L.extract(px([[[17, 17, 17, 255], 1]]))).map(x => x.main), ["#111111", "#081A3D"].slice(0, 2), "a black logo: its own ink, or our colors");
  assert.equal(L.head(L.extract(px([[[255, 255, 255, 255], 1]])), { main: "#0E6E6E", accent: "#C7EAE8" }), "main", "a white logo stands on the dark color");
  assert.deepEqual(L.extract(new Uint8ClampedArray(400)), [], "an empty picture has no color");
});

/* ---------- the server ---------- */
const db = new NetlifyDB(); process.env.TC_LOCAL_DB = await db.start(); await db.applyMigrations(path.join(root, "netlify/database/migrations"));
process.env.TC_SETUP_CODE = "SETUP-123"; process.env.TC_NO_BUILTIN = "1"; process.env.TC_TIME = "2026-12-08T10:00:00+01:00"; delete process.env.ANTHROPIC_API_KEY; delete process.env.TC_CLAUDE_KEY;
const api = (await import("../../netlify/functions/api.mjs")).default, { setClock } = await import("../cruises.mjs"), { q } = await import("../db.mjs");
test.after(async () => { await db.stop().catch(() => {}); setTimeout(() => process.exit(0), 50); });
const browser = () => { let cookie = ""; return async (method, p, data, opt = {}) => {
  const res = await api(new Request("https://app.test/" + (opt.raw ? p : "api/" + p), { method, headers: { "content-type": "application/json", "x-tc": "1", ...(cookie ? { cookie } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) }), { ip: "10.0.0.1" });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0].endsWith("=") ? "" : sc.split(";")[0];
  return { status: res.status, headers: res.headers, body: /json/.test(res.headers.get("content-type") || "") ? await res.json() : await res.arrayBuffer() }; }; };
const prog = (sid, title, start = "2026-12-05", n = 8, port = "Frankfurt") => ({ sid, title, name: title + " internal", start, from: "12:00", until: "12:00", guests: 50, days: Array.from({ length: n }, (_, i) => ({ port: i ? "Mainz" : port, country: "Germany", img: "", arrive: "", aboard: "", depart: "", note: "", events: [{ id: "a" + i, t: "12:00", e: "14:00", title: "Lunch", venue: "The Restaurant", note: "", cat: "dining" }] })) });
const guest = browser(), boss = browser(), onC = browser(), onE = browser(), office = browser(); let idE, idC;
const png = (w, h) => { const crc = b => { let c, r = ~0; for (const x of b) { c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; }, part = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, "latin1"); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; }, ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", ih), part("IDAT", deflateSync(Buffer.alloc((w * 4 + 1) * h, 90))), part("IEND", Buffer.alloc(0))]).toString("base64"); };
const add = async (who, name, role, ships) => { const r = await boss("POST", "users", { name, email: name.toLowerCase() + "@test.com", role, ...(ships ? { ships } : {}) }); assert.equal(r.status, 201, JSON.stringify(r.body)); await who("POST", "login", { email: name.toLowerCase() + "@test.com", password: r.body.code }); assert.equal((await who("POST", "password", { current: r.body.code, next: name + "-pass-2026" })).status, 200); return r.body.users.find(u => u.name === name); };

test("one ship sails: nothing of what guests get has changed", async () => {
  assert.equal((await boss("POST", "setup", { name: "Admin", email: "admin@test.com", password: "admin-pass-2026", code: "SETUP-123" })).status, 201);
  assert.equal((await boss("PUT", "program", { program: prog("con-1", "Rhine"), base: 0, summary: "t" })).status, 200);
  const r = await guest("GET", "program"); assert.equal(r.body.sid, "con-1"); for (const k of ["ship", "brand", "ships"]) assert.ok(!(k in r.body), k + " is not sent");
  assert.deepEqual((await guest("GET", "program?s=connect")).body, r.body); assert.deepEqual((await guest("GET", "program?s=no-such-ship")).body, r.body, "an address with a wrong ship is the plain address");
  const w = (await boss("GET", "workspace")).body; assert.equal(w.ship, "connect"); assert.deepEqual(w.ships.map(x => x.name), ["Transcend Connect", "Transcend Evolve", "Transcend Create"]);
});
test("a second ship: its own cruise, its own address, at the same time", async () => {
  assert.equal((await boss("PUT", "draft", { sid: "evo-1", ship: "evolve", draft: prog("evo-1", "Danube", "2026-12-05", 8, "Passau"), ver: 0 })).status, 200);
  const d = (await boss("GET", "workspace?ship=evolve")).body; assert.deepEqual([d.ship, d.cruises.map(c => c.sid)], ["evolve", ["evo-1"]]); assert.deepEqual((await boss("GET", "workspace?ship=connect")).body.cruises.map(c => c.sid), ["con-1"]);
  assert.equal((await boss("PUT", "program", { program: prog("evo-1", "Danube", "2026-12-05", 8, "Passau"), base: 0, summary: "t" })).status, 200);
  const e = (await guest("GET", "program?s=evolve")).body, c = (await guest("GET", "program?s=connect")).body, none = (await guest("GET", "program")).body;
  assert.deepEqual([e.sid, e.ship.name, c.sid, "ship" in c], ["evo-1", "Transcend Evolve", "con-1", false]); assert.equal(none.sid, "con-1", "a phone that says nothing is on Connect"); assert.deepEqual(none.ships.map(x => x.id), ["connect", "evolve"], "and it can ask the guest");
  assert.equal((await guest("GET", "program?s=create")).body.sid, "", "a ship without a cruise shows the welcome page, never the cruise of another ship"); assert.equal((await guest("GET", "program?s=create")).body.program, null);
  assert.ok(!JSON.stringify(e).includes("internal"), "guests never get the internal name");
});
test("the team of one ship sees and changes only that ship", async () => {
  idC = (await add(onC, "Carla", "ship")).id; const e = await add(onE, "Emil", "ship", ["evolve"]); idE = e.id; assert.deepEqual(e.ships, ["evolve"]); await add(office, "Olga", "management");
  const w = (await onE("GET", "workspace")).body; assert.deepEqual([w.ship, w.ships.map(x => x.id), w.cruises.map(c => c.sid)], ["evolve", ["evolve"], ["evo-1"]]);
  assert.deepEqual((await onC("GET", "workspace")).body.ships.map(x => x.id), ["connect"], "a ship team without a choice stays on Connect"); assert.equal((await office("GET", "workspace")).body.ships.length, 3);
  assert.equal((await onE("GET", "workspace?ship=connect")).body.ship, "evolve"); assert.deepEqual((await onE("GET", "workspace?cruise=con-1")).body.cruises.map(c => c.sid), ["evo-1"], "asking for the cruise of another ship opens the own one");
  for (const [m, p, b] of [["PUT", "draft", { sid: "con-1", draft: prog("con-1", "Mine"), ver: 0 }], ["PUT", "program", { program: prog("con-1", "Mine"), base: 1, summary: "x" }], ["PUT", "guests?sid=con-1", { list: [] }], ["GET", "guests?sid=con-1"], ["GET", "feedback?sid=con-1"], ["PUT", "cruises/con-1/ship", { ship: "evolve" }]]) { const r = await onE(m, p, b); assert.equal(r.status, 403, m + " " + p + " " + r.status); }
  assert.deepEqual((await onE("GET", "sailings?ship=all")).body.sailings.map(s => s.sid).filter(s => s !== "evo-1"), []);
  // nothing at all about the other ship, in any answer an Evolve crew member can get
  for (const p of ["workspace", "workspace?ship=connect", "workspace?cruise=con-1", "sailings", "sailings?ship=connect", "feedback", "feedback?sid=evo-1", "guests?sid=evo-1", "reports?sid=evo-1", "fraud", "word?s=connect", "word?c=con-1", "crewcode?ship=connect", "me"]) { const r = await onE("GET", p), t = JSON.stringify(r.body); assert.ok(!/con-1|Transcend Connect|Rhine|Carla/.test(t), p + " says something about Connect: " + (/.{40}(con-1|Transcend Connect|Rhine|Carla).{40}/.exec(t) || [])[0]); }
  for (const p of ["users", "insights?sid=evo-1"]) assert.equal((await onE("GET", p)).status, 403, p);
  assert.equal((await guest("GET", "program?s=connect")).body.ver, 1, "Connect is untouched");
});
test("one ship for each crew member, the whole fleet for the office, and a move counts at once", async () => {
  const at = async () => (await onE("GET", "workspace")).body.ships.map(x => x.id), row = r => { const u = r.body.users.find(x => x.id === idE); return [u.role, u.ships]; };
  for (const ships of [["connect", "evolve"], ["*"], ["atlantis"], []]) assert.equal((await boss("PATCH", "users/" + idE, { ships })).status, 400, "a crew member has exactly one ship: " + ships); assert.deepEqual(await at(), ["evolve"]);
  assert.equal((await onE("PATCH", "users/" + idE, { ships: ["connect"] })).status, 403, "nobody of the crew moves himself"); assert.deepEqual(row(await office("PATCH", "users/" + idE, { ships: ["connect"] })), ["ship", ["connect"]], "management can"); assert.deepEqual(await at(), ["connect"]); assert.equal((await onE("GET", "feedback?sid=evo-1")).status, 403, "the old ship is closed from that moment");
  assert.deepEqual(row(await office("PATCH", "users/" + idE, { ships: ["evolve"] })), ["ship", ["evolve"]]); assert.deepEqual(await at(), ["evolve"]);
  assert.deepEqual(row(await boss("PATCH", "users/" + idE, { role: "management" })), ["management", []], "a manager has the whole fleet"); assert.equal((await at()).length, 3); assert.equal((await boss("PATCH", "users/" + idE, { ships: ["evolve"] })).status, 400, "and cannot be put on one ship");
  assert.deepEqual(row(await boss("PATCH", "users/" + idE, { role: "ship", ships: ["evolve"] })), ["ship", ["evolve"]]); assert.deepEqual(await at(), ["evolve"]);
  const acts = async w => JSON.stringify((await w("GET", "workspace")).body.activity); assert.ok(!/Carla|Olga, management/.test(await acts(onE)), "the activity of other ships and of the office stays there"); assert.ok(/Carla/.test(await acts(onC)) && !/on Transcend Evolve/.test(await acts(onC)));
  await q(`UPDATE users SET ships = '{}' WHERE id = $1`, [idE]); assert.deepEqual(await at(), ["connect"], "a crew login without a ship gets the first ship, never all of them"); await q(`UPDATE users SET ships = '{evolve}' WHERE id = $1`, [idE]);
});
test("a guest is found on the right ship, and asked only when two fit", async () => {
  for (const [sid, list] of [["con-1", [{ name: "Ann Smith", room: "204" }, { name: "Paul West", room: "110" }]], ["evo-1", [{ name: "John Smith", room: "204" }, { name: "Rosa Lind", room: "311" }]]]) assert.equal((await boss("PUT", "guests?sid=" + sid, { list })).status, 200);
  const g = (await guest("GET", "program")).body; assert.deepEqual([g.signin, g.sid, "ships" in g, g.ship], [1, "", false, { id: "", name: "Transcend Cruises" }], "every ship asks for a sign in: the name finds the ship");
  const rosa = (await guest("POST", "guest", { name: "Lind", room: "311" })).body; assert.deepEqual([rosa.sid, rosa.ship.id], ["evo-1", "evolve"]); const paul = (await guest("POST", "guest", { name: "West", room: "110" })).body; assert.equal(paul.sid, "con-1"); assert.ok(!("ship" in paul));
  const two = (await guest("POST", "guest", { name: "Smith", room: "204" })).body; assert.equal(two.ships, true); assert.deepEqual(two.choose.map(x => x.ship).sort(), ["Transcend Connect", "Transcend Evolve"]);
  const pick = (await guest("POST", "guest", { name: "Smith", room: "204", pick: two.choose.find(x => x.ship === "Transcend Evolve").id })).body; assert.deepEqual([pick.sid, pick.name], ["evo-1", "John Smith"]);
  assert.equal((await guest("POST", "guest", { name: "Smith", room: "204", ship: "evolve" })).body.name, "John Smith", "the code on board already says the ship");
  assert.equal((await guest("GET", `program?s=evolve&k=${rosa.k}`)).body.sid, "evo-1"); assert.equal((await guest("GET", `program?s=connect&k=${rosa.k}`)).body.signin, 1, "the word of one ship does not open the other");
});
test("ratings are filed under the cruise of the guest, and each ship has its own numbers", async () => {
  for (const [sid, n] of [["con-1", 5], ["con-1", 4], ["evo-1", 2]]) assert.ok((await guest("POST", "feedback", { sid, rating: n, topic: "Food and dining", day: 4, cid: "c-ships-" + sid + n, text: "t" })).status < 300);
  assert.equal((await boss("GET", "feedback?sid=con-1")).body.feedback.length, 2); assert.equal((await onE("GET", "feedback?sid=evo-1")).body.feedback.length, 1);
  assert.deepEqual((await onE("GET", "sailings")).body.sailings.map(s => [s.sid, s.ship]), [["evo-1", "evolve"]]); assert.deepEqual((await boss("GET", "sailings?ship=all")).body.sailings.map(s => s.sid).sort(), ["con-1", "evo-1"]);
});
test("the crew code: each ship has its own", async () => {
  const a = (await boss("PUT", "crewcode?ship=connect", {})).body.code, b = (await boss("PUT", "crewcode?ship=evolve", {})).body.code; assert.ok(a && b); assert.equal((await boss("GET", "crewcode?ship=connect")).body.code, a, "a new code for Evolve leaves Connect alone");
  const c = (await guest("POST", "guest", { name: "crew", room: "400" })).body; assert.deepEqual(c.crewShip.map(x => x.id), ["connect", "evolve"]); const d = (await guest("POST", "guest", { name: "crew", room: "400", ship: "evolve" })).body; assert.ok(d.crew); assert.equal(d.ship.id, "evolve");
});
test("the client brand: only the admin, only for one cruise, always readable", async () => {
  const put = (who, sid, brand) => who("PUT", `cruises/${sid}/brand`, { brand }); for (const who of [onE, office]) assert.equal((await put(who, "evo-1", { main: "#0E6E6E", accent: "#C7EAE8" })).status, 403);
  const f = (await boss("POST", "brand/file", { data: png(300, 80) })); assert.deepEqual([f.status, f.body.w, f.body.h], [201, 300, 80]);
  for (const data of ["", "x", Buffer.from("<svg onload=alert(1)>".repeat(9)).toString("base64"), Buffer.alloc(900, 1).toString("base64")]) assert.equal((await boss("POST", "brand/file", { data })).status, 400); assert.equal((await office("POST", "brand/file", { data: png(20, 20) })).status, 403);
  const before = (await guest("GET", "program?s=connect")).body, r = await put(boss, "evo-1", { main: "#33CC99", accent: "#114433", em: "#FFFFFF", head: "sideways", logo: f.body.id, w: 300, h: 80, icon: f.body.id, name: "  Harbor   and Vale ", hello: "Welcome", evil: "<script>" }); assert.equal(r.status, 200);
  const b = r.body.brand; assert.ok(L.contrast("#FFFFFF", b.main) >= 7 && L.contrast(b.main, b.accent) >= 5.5); assert.deepEqual([b.head, b.name, b.logo, "evil" in b], ["accent", "Harbor and Vale", f.body.id, false]);
  assert.deepEqual((await guest("GET", "program?s=evolve")).body.brand, b, "the sign in page already has it"); assert.deepEqual((await guest("GET", "program?s=connect")).body, before, "the other cruise has not changed");
  assert.equal((await guest("GET", "program?c=evo-1")).body.brand.name, "Harbor and Vale"); assert.equal((await put(boss, "evo-1", { ...b, quiet: true })).status, 200); assert.ok(!("brand" in (await guest("GET", "program?s=evolve")).body), "quiet: nothing before the sign in");
  const rosa = (await guest("POST", "guest", { name: "Lind", room: "311", ship: "evolve" })).body; assert.equal(rosa.brand.name, "Harbor and Vale"); assert.equal((await guest("GET", `program?s=evolve&k=${rosa.k}`)).body.brand.name, "Harbor and Vale");
  const img = await guest("GET", `brand/${f.body.id}.png`, undefined, { raw: true }); assert.deepEqual([img.status, img.headers.get("content-type")], [200, "image/png"]); assert.match(img.headers.get("cache-control"), /immutable/); assert.equal((await guest("GET", "brand/" + "0".repeat(32) + ".png", undefined, { raw: true })).status, 404);
  const mf = (await guest("GET", "manifest?c=evo-1")).body; assert.ok(!JSON.stringify(mf).includes("Harbor"), "quiet: the icon does not tell the name either"); await put(boss, "evo-1", b); assert.ok(JSON.stringify((await guest("GET", "manifest?c=evo-1")).body).includes("Harbor and Vale"));
  assert.equal((await boss("PUT", "program", { program: prog("evo-1", "Danube Two"), base: 2, summary: "t" })).status, 200); assert.equal((await guest("GET", "program?s=evolve")).body.brand.name, "Harbor and Vale", "a new program keeps the brand");
  assert.equal((await put(boss, "evo-1", null)).status, 200); assert.ok(!("brand" in (await guest("GET", "program?s=evolve")).body)); assert.equal((await put(boss, "nope", b)).status, 404); assert.equal((await put(boss, "evo-1", { ...b, logo: "f".repeat(32) })).status, 400);
  assert.equal((await boss("POST", "brand/colors", { data: png(20, 20), colors: [] })).status, 503, "no AI on this site: said plainly, the measured colors stay");
});
test("a cruise moves to another ship with everything it has, but never while guests see it", async () => {
  assert.equal((await office("PUT", "cruises/con-1/ship", { ship: "create" })).status, 409); assert.equal((await office("PUT", "program", { program: prog("con-2", "Main", "2027-03-01"), base: 0, summary: "t" })).status, 200);
  assert.equal((await office("PUT", "cruises/con-2/ship", { ship: "create" })).status, 200); assert.deepEqual((await boss("GET", "workspace?ship=create")).body.cruises.map(c => c.sid), ["con-2"]); assert.deepEqual((await onC("GET", "workspace")).body.cruises.map(c => c.sid), ["con-1"]);
  assert.equal((await office("PUT", "cruises/con-2/ship", { ship: "atlantis" })).status, 400);
});
test("the list of ships: added and renamed by the admin, printed codes stay valid", async () => {
  assert.equal((await office("POST", "ships", { name: "Transcend Four" })).status, 403); const r = await boss("POST", "ships", { name: "Transcend Four" }); assert.deepEqual(r.body.ships.at(-1), { id: "four", name: "Transcend Four" }); assert.equal((await boss("POST", "ships", { name: "transcend four" })).status, 409);
  await boss("PATCH", "ships/evolve", { name: "Transcend Evolve II" }); const g = (await guest("GET", "program?s=evolve")).body; assert.deepEqual([g.ship, g.signin], [{ id: "evolve", name: "Transcend Evolve II" }, 1]);
});
test("only another ship sails: the plain address, printed on Connect, never shows that cruise unasked", async () => {
  setClock("2026-12-12T12:30:00+01:00"); await boss("PUT", "program", { program: prog("evo-2", "Later", "2026-12-12"), base: 0, summary: "t" }).then(async r => { if (r.status !== 200) { await boss("PUT", "draft", { sid: "evo-2", ship: "evolve", draft: prog("evo-2", "Later", "2026-12-12"), ver: 0 }); } });
  await q(`INSERT INTO cruise_meta (sid, ship) VALUES ('evo-2', 'evolve') ON CONFLICT (sid) DO UPDATE SET ship = 'evolve'`); await boss("GET", "workspace?ship=evolve");       // the shelf follows
  const plain = (await guest("GET", "program")).body; assert.deepEqual([plain.sid, plain.program, plain.ships.map(x => x.id)], ["", null, ["connect", "evolve"]]); assert.equal((await guest("GET", "program?s=evolve")).body.sid, "evo-2"); assert.equal((await guest("GET", "program?s=connect")).body.sid, "");
  setClock("2026-12-08T10:00:00+01:00");
});
test("after one ship is done, the late reviews of both ships still arrive", async () => {
  setClock("2026-12-14T11:59:00+01:00"); assert.ok((await guest("POST", "feedback", { sid: "evo-1", kind: "survey", rating: 5, answers: { Cleanliness: 5 }, recommend: 10, cid: "c-late-evolve-1" })).status < 300);
  setClock("2026-12-14T12:01:00+01:00"); assert.equal((await guest("POST", "feedback", { sid: "evo-1", kind: "survey", rating: 5, answers: { Cleanliness: 5 }, recommend: 10, cid: "c-late-evolve-2" })).status, 410);
  assert.equal((await q(`SELECT count(*)::int AS n FROM cruise_meta WHERE sid = 'con-1'`))[0].n, 0, "Connect's cruise never needed a line in the new table");
});
