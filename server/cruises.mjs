// Cruises by date.
//
// Every cruise has a first day, a start time on that day and an end time on its last day. All of it is ship time.
// Guests see a cruise only between its start and its end. If two are running, the one that started later. When none is
// running they see no cruise at all: a welcome page without a schedule, an itinerary or a cruise name. So a guest never
// sees the program of a cruise that is over, or of one that has not begun. A program without a first day is a
// demonstration: it is always "running", behind every cruise that has dates.
//
// One exception, set by the team per cruise (early): a cruise that is open for guests before it starts. While no cruise
// is running, guests then already see the next cruise, if it is that one. A running cruise always comes first, so
// opening a cruise early never takes the program away from the guests who are on board. Its numbers still count from its start.
//
// The same rule is written once more in site/index.html (function running), for phones that have no connection, and in
// site/crew.js (pick), for what the publish sheet says. server/test/api.test.mjs checks this copy, tests/browser/swap.py
// checks that a phone decides the same with and without the server.
import "./window-on.mjs";
import "../site/program.js";
import { FILE } from "./window-off.mjs";

export const TZ = "Europe/Berlin";          // every itinerary sails in Central European Time
// The clock. On the live site it is simply the time. The local copy and the tests can set TC_TIME (a moment such as
// 2026-12-08T09:00:00+01:00): the server then lives from that moment on, so a test can stand in the middle of a cruise.
let shift = process.env.TC_TIME && Number.isFinite(Date.parse(process.env.TC_TIME)) ? Date.parse(process.env.TC_TIME) - Date.now() : 0;
export const clock = () => Date.now() + shift;
export const setClock = moment => { shift = Date.parse(moment) - Date.now(); };       // tests move through a cruise with this
const HM = /^([01]\d|2[0-3]):[0-5]\d$/, ISO = /^\d{4}-\d{2}-\d{2}$/;
const pad = n => String(n).padStart(2, "0");
let fmt = null;
const parts = ms => { fmt = fmt || new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const p = {}; for (const x of fmt.formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = +x.value; return p; };
// The ship's clock as text, "2026-12-08T10:30". Two such texts compare the way the moments do.
export const shipNow = (ms = clock()) => { const p = parts(ms); return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour % 24)}:${pad(p.minute)}`; };
// The moment a ship time stands for, in milliseconds. Summer and winter time are taken from the calendar of the time zone.
export function toUtc(local) {
  const g = Date.parse(String(local) + ":00Z"); if (!Number.isFinite(g)) return null;
  const off = ms => { const p = parts(ms); return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - ms; };
  return g - off(g - off(g));
}
export const addDays = (iso, n) => { const [y, m, d] = iso.split("-").map(Number), x = new Date(Date.UTC(y, m - 1, d + n)); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
// From when to when a cruise runs. a and b are ship times as text.
export function windowOf(p) {
  if (!p || !ISO.test(p.start || "")) return { a: "", b: "9999" };
  const n = Math.max(1, Array.isArray(p.days) ? p.days.length : 1);
  return { a: p.start + "T" + (HM.test(p.from || "") ? p.from : "00:00"), b: addDays(p.start, n - 1) + "T" + (HM.test(p.until || "") ? p.until : "23:59"), ...(p.early === true ? { early: true } : {}) };
}
// Which of these cruises guests see at this moment: the one that is running. Nothing is running: the next one, if the team
// has opened it for guests before its start, and otherwise none. Each entry carries sid, a and b, and early if it is set.
const by = (f, dir) => (x, y) => (f(x) === f(y) ? (x.sid < y.sid ? -1 : 1) : (f(x) < f(y) ? -dir : dir));
export function choose(list, now = shipNow()) {
  const on = list.filter(x => x.a <= now && now <= x.b).sort(by(x => x.a, -1))[0];              // of two that run at once: the one that started last
  if (on) return on;
  const next = list.filter(x => x.a > now).sort(by(x => x.a, 1))[0];                            // only the very next cruise can be open early, never one behind it
  return next && next.early === true ? next : null;
}
// The cruise the team most likely means when none is named: the running one, else the next one, else the one that ended last.
export function nearest(list, now = shipNow()) {
  return choose(list, now) || list.filter(x => x.a > now).sort(by(x => x.a, 1))[0] || list.filter(x => x.b < now).sort(by(x => x.b, -1))[0] || null;
}
// When the next cruise starts, as ship time. Empty when none is coming. This is all a guest phone is told about a cruise that has not begun.
export const opensNext = (list, now = shipNow()) => list.map(x => x.a).filter(a => a > now).sort()[0] || "";
export const stateOf = (x, now = shipNow()) => (x.a <= now && now <= x.b ? "running" : x.a > now ? "coming" : "ended");

// The cruise that comes with the app. Tests switch it off or put their own in its place.
let built = process.env.TC_NO_BUILTIN ? null : FILE;
export const builtin = () => built;
export const setBuiltin = p => { built = p; };
