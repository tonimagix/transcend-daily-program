// After the cruise: the survey link for the guests of a cruise, and the one for the client who chartered the ship.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NetlifyDB } from "@netlify/database-dev";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const db = new NetlifyDB(); process.env.TC_LOCAL_DB = await db.start(); await db.applyMigrations(path.join(root, "netlify/database/migrations"));
process.env.TC_SETUP_CODE = "SETUP-123"; process.env.TC_NO_BUILTIN = "1"; process.env.TC_TIME = "2026-12-10T10:00:00+01:00"; delete process.env.ANTHROPIC_API_KEY; delete process.env.TC_CLAUDE_KEY;
const api = (await import("../../netlify/functions/api.mjs")).default, { setClock } = await import("../cruises.mjs"), { q, asked } = await import("../db.mjs");
test.after(async () => { await db.stop().catch(() => {}); setTimeout(() => process.exit(0), 50); });
const browser = () => { let cookie = ""; return async (method, p, data, ip = "10.0.0.1") => {
  const res = await api(new Request("https://app.test/api/" + p, { method, headers: { "content-type": "application/json", "x-tc": "1", ...(cookie ? { cookie } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) }), { ip });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0].endsWith("=") ? "" : sc.split(";")[0]; return { status: res.status, headers: res.headers, body: await res.json() }; }; };
const prog = (sid, title, start) => ({ sid, title, name: title + " internal", start, from: "12:00", until: "12:00", guests: 50, days: Array.from({ length: 8 }, (_, i) => ({ port: "Mainz", country: "Germany", img: "", arrive: "", aboard: "", depart: "", note: "", events: [{ id: "a" + i, t: "12:00", e: "14:00", title: "Lunch", venue: "The Restaurant", note: "", cat: "dining" }] })) });
const guest = browser(), boss = browser(), crew = browser(), exec = browser(), other = browser();
const add = async (who, name, role, ships) => { const r = await boss("POST", "users", { name, email: name.toLowerCase() + "@test.com", role, ...(ships ? { ships } : {}) }); await who("POST", "login", { email: name.toLowerCase() + "@test.com", password: r.body.code }); assert.equal((await who("POST", "password", { current: r.body.code, next: name + "-pass-2026" })).status, 200); };
const survey = (sid, cid, extra = {}) => ({ sid, kind: "survey", rating: 5, answers: { Cleanliness: 5, Stateroom: 4 }, recommend: 9, text: "Lovely", day: 8, cid, ...extra });
const QS = [{ q: "How did the charter meet your goals?", t: "stars" }, { q: "How likely are you to charter again?", t: "ten" }, { q: "What should we keep?", t: "words" }, { q: "What should we change?", t: "words" }];
let gk, ck;

test("only the office makes a survey link, and only for a published cruise", async () => {
  assert.equal((await boss("POST", "setup", { name: "Admin", email: "admin@test.com", password: "admin-pass-2026", code: "SETUP-123" })).status, 201);
  assert.equal((await boss("PUT", "program", { program: prog("old-1", "Rhine", "2026-12-01"), base: 0, summary: "t" })).status, 200);       // ended Dec 8, 12:00 PM
  assert.equal((await boss("PUT", "draft", { sid: "evo-1", ship: "evolve", draft: prog("evo-1", "Danube", "2026-12-01"), ver: 0 })).status, 200); assert.equal((await boss("PUT", "program", { program: prog("evo-1", "Danube", "2026-12-01"), base: 0, summary: "t" })).status, 200);
  await add(crew, "Carla", "ship", ["connect"]); await add(exec, "Peter", "executive"); await add(other, "Emil", "ship", ["evolve"]);
  for (const who of [crew, exec]) assert.equal((await who("PUT", "links?sid=old-1", { kind: "guest", until: "2027-01-15" })).status, 403);
  for (const [until, why] of [["", "no day"], ["2026-12-09", "a day in the past"], ["soon", "no date"]]) assert.equal((await boss("PUT", "links?sid=old-1", { kind: "guest", until })).status, 400, why);
  assert.equal((await boss("PUT", "links?sid=nope", { kind: "guest", until: "2027-01-15" })).status, 409); assert.equal((await boss("PUT", "links?sid=old-1", { kind: "client", until: "2027-01-15", questions: [{ q: "  " }] })).status, 400, "a client survey needs a question");
  const before = (await boss("GET", "links?sid=old-1")).body; assert.deepEqual([before.guest, before.client, before.standard], [null, null, []]);
});
test("the guest link: the review can be left after the 48 hours, until the day the office chose, and not a minute longer", async () => {
  assert.equal((await guest("POST", "feedback", survey("old-1", "late-0000001"))).status, 201, "inside the 48 hours everyone can");
  setClock("2026-12-12T10:00:00+01:00"); assert.equal((await guest("POST", "feedback", survey("old-1", "late-0000002"))).status, 410, "after them nobody can");
  const r = await boss("PUT", "links?sid=old-1", { kind: "guest", until: "2026-12-20" }); assert.equal(r.status, 200); gk = r.body.guest.key; assert.match(gk, /^[a-f0-9]{24}$/); assert.deepEqual([r.body.guest.until, r.body.guest.open], ["2026-12-20", true]);
  const plain = (await guest("GET", "program?c=old-1")).body, mine = (await guest("GET", `program?c=old-1&r=${gk}`)).body; assert.ok(!("rv" in plain), "a phone without the key is told nothing"); assert.deepEqual([mine.c, mine.rv, mine.facts.sid], ["over", "2026-12-20T23:59", "old-1"]);
  assert.match((await guest("GET", `program?c=old-1&r=${gk}`)).headers.get("netlify-vary"), /\br\b/, "the answer with a key is never served to a phone without one");
  assert.ok(!("rv" in (await guest("GET", "program?c=old-1&r=" + "0".repeat(24))).body)); assert.ok(!("rv" in (await guest("GET", `program?c=evo-1&r=${gk}`)).body), "the key of one cruise opens no other");
  const n0 = asked.n; assert.equal((await guest("POST", "feedback", survey("old-1", "link-0000001", { rv: gk }))).status, 201); await guest("GET", `program?c=old-1&r=${gk}`); assert.equal(asked.n, n0, "the database sleeps through all of it");
  assert.equal((await guest("POST", "feedback", survey("old-1", "link-0000002", { rv: "0".repeat(24) }))).status, 410); assert.equal((await guest("POST", "feedback", survey("evo-1", "link-0000003", { rv: gk }))).status, 410); assert.equal((await guest("POST", "feedback", { sid: "old-1", rating: 5, topic: "Stateroom", cid: "link-0000004", rv: gk })).status, 410, "the link is for the survey, not for quick feedback");
  const fb = (await boss("GET", "feedback?sid=old-1")).body.feedback, ids = new Set(fb.filter(f => f.set).map(f => f.set)); assert.equal(ids.size, 2, "both surveys count in the KPI of the cruise: " + fb.length); assert.ok(fb.some(f => f.kind === "recommend"));
  assert.equal((await boss("PUT", "links?sid=old-1", { kind: "guest", until: "2026-12-22" })).body.guest.key, gk, "a new last day keeps the link that was sent out");
  setClock("2026-12-22T23:58:00+01:00"); assert.equal((await guest("POST", "feedback", survey("old-1", "link-0000005", { rv: gk }))).status, 201); setClock("2026-12-23T00:01:00+01:00"); assert.equal((await guest("POST", "feedback", survey("old-1", "link-0000006", { rv: gk }))).status, 410); assert.ok(!("rv" in (await guest("GET", `program?c=old-1&r=${gk}`)).body));
  assert.equal((await boss("GET", "links?sid=old-1")).body.guest.open, false); setClock("2026-12-12T10:00:00+01:00");
});
test("the ship team sees the guest link of its own ship, and nothing of the client survey", async () => {
  const mine = (await crew("GET", "links?sid=old-1")).body; assert.equal(mine.guest.key, gk); assert.ok(!("client" in mine) && !("standard" in mine)); assert.equal((await other("GET", "links?sid=old-1")).status, 403); assert.equal((await crew("DELETE", "links?sid=old-1&kind=guest")).status, 403);
  assert.equal((await crew("GET", "client/answers?sid=old-1")).status, 403);
});
test("the client survey: up to four questions written by the office, answered without waking the database", async () => {
  const r = await boss("PUT", "links?sid=old-1", { kind: "client", until: "2026-12-31", questions: [...QS, { q: "A fifth one?", t: "stars" }, { q: "", t: "ten" }] }); assert.equal(r.status, 200); ck = r.body.client.key; assert.deepEqual(r.body.client.questions, QS, "four at most"); assert.notEqual(ck, gk);
  const n0 = asked.n, page = (await guest("GET", "client?k=" + ck)).body; assert.deepEqual([page.open, page.title, page.ship, page.a.slice(0, 10), page.questions], [true, "Rhine", "Transcend Connect", "2026-12-01", QS]); assert.ok(!JSON.stringify(page).includes("internal"), "never the internal name");
  assert.equal((await guest("GET", "client?k=" + "0".repeat(24))).status, 404); assert.equal((await guest("GET", "client?k=" + gk)).status, 404, "the guest key is no client key");
  assert.equal((await guest("POST", "client", { k: ck, answers: [null, null, " ", ""] })).status, 400); assert.equal((await guest("POST", "client", { k: ck, answers: [9, 14, "", ""] })).status, 400, "numbers outside the scale are no answer");
  const send = (answers, name, cid, ip) => guest("POST", "client", { k: ck, answers, name, cid }, ip); assert.equal((await send([5, 9, "The crew", "<b>Earlier</b> boarding"], "Dana Client", "client-00001")).status, 201); assert.equal((await send([5, 9, "The crew", "x"], "Dana Client", "client-00001")).status, 201, "sent twice on weak Wi-Fi");
  assert.equal((await send([4, null, "", "Nothing"], "", "client-00002")).status, 201); assert.equal(asked.n, n0, "nothing so far has woken the database");
  assert.equal((await exec("GET", "client/answers?sid=old-1")).status, 200); const A = (await boss("GET", "client/answers?sid=old-1")).body; assert.equal(A.answers.length, 2, "kept once"); assert.deepEqual(A.link, { until: "2026-12-31", open: true });
  const dana = A.answers.find(a => a.name === "Dana Client"); assert.deepEqual(dana.answers.map(x => x.v), [5, 9, "The crew", "<b>Earlier</b> boarding"]); assert.deepEqual(dana.answers.map(x => x.q), QS.map(x => x.q)); assert.equal((await boss("GET", "links?sid=old-1")).body.client.answers, 2);
  assert.equal((await boss("GET", "feedback?sid=old-1")).body.feedback.filter(f => /crew|Nothing/.test(f.text || "")).length, 0, "the client's answers are not guest ratings"); assert.equal((await q(`SELECT count(*)::int AS n FROM feedback WHERE comment LIKE '%Earlier%'`))[0].n, 0);
  for (let i = 0; i < 45; i++) await send([5, null, "", ""], "", "flood-" + String(i).padStart(5, "0"), "10.9.9.9"); assert.equal((await send([5, null, "", ""], "", "flood-99999", "10.9.9.9")).status, 429, "a machine is stopped"); assert.equal((await send([3, null, "", ""], "", "client-00003")).status, 201, "another network is not");
});
test("questions changed later leave old answers as they were, and the last ones are the standard for the next cruise", async () => {
  const r = await boss("PUT", "links?sid=old-1", { kind: "client", until: "2026-12-31", questions: [{ q: "One new question", t: "ten" }] }); assert.equal(r.body.client.key, ck, "the link stays"); assert.deepEqual((await guest("GET", "client?k=" + ck)).body.questions, [{ q: "One new question", t: "ten" }]);
  assert.ok((await boss("GET", "client/answers?sid=old-1")).body.answers.some(a => a.answers.some(x => x.q === QS[0].q && x.v === 5))); assert.deepEqual((await boss("GET", "links?sid=evo-1")).body.standard, [{ q: "One new question", t: "ten" }]);
});
test("closing a link stops it at once, and a cruise taken off the list takes its links with it", async () => {
  assert.equal((await boss("DELETE", "links?sid=old-1&kind=client")).body.client, null); assert.equal((await guest("GET", "client?k=" + ck)).status, 404); assert.equal((await guest("POST", "client", { k: ck, answers: [5] })).status, 404); assert.equal((await boss("GET", "client/answers?sid=old-1")).body.answers.length > 0, true, "what was answered stays");
  const again = (await boss("PUT", "links?sid=old-1", { kind: "client", until: "2026-12-31", questions: QS })).body.client.key; assert.notEqual(again, ck, "a link made again is a new link");
  assert.equal((await boss("DELETE", "cruises/old-1")).status, 200); assert.equal((await guest("GET", "client?k=" + again)).status, 404); assert.equal((await guest("POST", "feedback", survey("old-1", "gone-0000001", { rv: gk }))).status < 300 ? "taken" : "closed", "taken", "a cruise off the list is no longer known, so its ratings are kept as before");
  assert.equal((await q(`SELECT count(*)::int AS n FROM survey_links WHERE sid = 'old-1'`))[0].n, 0);
});
