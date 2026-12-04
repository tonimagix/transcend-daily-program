// The shelf beside the database.
//
// The database costs money for every hour it is awake, and it stays awake for five minutes after each question.
// Guests' phones ask for the program all day and send ratings and usage counts. If every one of those reached the
// database it would never sleep. So what guests read and send goes on this shelf (Netlify Blobs) instead:
//
//   stamp        changes whenever the team changes something. An open workspace watches it.
//   in/fb/<id>   a rating a guest sent, waiting to be moved into the database.
//   in/ev/<id>   a batch of anonymous usage counts, waiting the same way.
//   bad/...      something that could not be moved. Kept for a look, never retried.
//   plan         the list of published cruises: which one, which version, from when to when.
//   sail/<sid>   the program of one cruise, as guests get it.
//   rep/<id>     the PDF of an official report, exactly as it was issued.
//
// The database is asked only when the team works: signing in, the workspace, publishing, KPIs, Insights.
// That is also when the waiting ratings and counts are moved in.
//
// Each waiting item is written once under its own name and removed after it is stored. Nothing here is counted
// up or changed in place, because the shelf has no way to make two writers take turns.
import { getStore } from "@netlify/blobs";

// Tests and the local server have no Netlify around them. They get a shelf in memory that behaves the same way.
function memory() {
  const m = new Map(), self = {
    fail: null,                                    // tests set this to make the shelf break: (operation, key) => true to fail
    _m: m,
    check(op, key) { if (self.fail && self.fail(op, key)) throw new Error("shelf not reachable (" + op + ")"); },
    async get(key, o = {}) { self.check("get", key); const v = m.get(key); return v === undefined ? null : o.type === "json" ? JSON.parse(v) : o.type === "arrayBuffer" ? (typeof v === "string" ? new TextEncoder().encode(v).buffer : v.slice(0)) : v; },
    // Text is kept as text. A file (the PDF of an official report) is kept as the bytes it is.
    async set(key, value, o = {}) { self.check("set", key); if (o.onlyIfNew && m.has(key)) return { modified: false };
      m.set(key, value instanceof ArrayBuffer ? value.slice(0) : ArrayBuffer.isView(value) ? value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) : String(value)); return { modified: true }; },
    async setJSON(key, value, o = {}) { return self.set(key, JSON.stringify(value), o); },
    async delete(key) { self.check("delete", key); m.delete(key); },
    async list(o = {}) { self.check("list", o.prefix || ""); return { blobs: [...m.keys()].filter(k => !o.prefix || k.startsWith(o.prefix)).sort().map(key => ({ key })) }; },
  };
  return self;
}
let mem = null;
export const memoryBox = () => (mem ||= memory());

// On Netlify the real shelf is used, and a failure is a failure: a rating must never land in memory that is gone a moment later.
// The live site has its own shelf. Every preview gets one of its own, so trying things on a preview can never touch what guests see.
export function box(context) {
  const hosted = !process.env.TC_LOCAL_DB && (!!globalThis.Netlify || !!process.env.AWS_LAMBDA_FUNCTION_NAME);
  if (!hosted) return memoryBox();
  const live = !!(context && context.deploy && context.deploy.context === "production");
  return getStore({ name: live ? "tc-live" : "tc-pre-" + String((context && context.deploy && context.deploy.id) || "x").replace(/[^a-zA-Z0-9]/g, "").slice(0, 40), consistency: "strong" });
}
export const newId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
