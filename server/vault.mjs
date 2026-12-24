// The safe for the Claude API key the master admin enters in the workspace.
//
// The key is sealed with AES-256-GCM before it is stored. The secret that seals and opens it never touches the database:
// it lives in the Netlify settings (TC_VAULT_KEY, or the setup code when that one is not set). Someone holding a copy of
// the database alone cannot read the key. The key is never sent to a browser and never written to a log: the workspace
// only ever gets its last four characters.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { q, one } from "./db.mjs";

const NAME = "claude";
const secretOf = () => String(process.env.TC_VAULT_KEY || process.env.TC_SETUP_CODE || "").trim();
let made = { from: null, key: null };
const sealKey = () => { const s = secretOf(); if (!s) return null; if (made.from !== s) made = { from: s, key: scryptSync(s, "tc-vault-v1", 32) }; return made.key; };
export const ready = () => !!sealKey();

export function seal(text) {
  const k = sealKey(); if (!k) throw new Error("no vault secret");
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k, iv), body = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}
export function open(sealed) {
  try {
    const k = sealKey(), [v, iv, tag, body] = String(sealed).split("."); if (!k || v !== "v1") return "";
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8");
  } catch { return ""; }       // sealed with another secret, or damaged: treated as no key
}

// What a Claude API key looks like. Anything else is refused before it is stored.
export const looksRight = k => /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(k);
export const hintOf = k => k.slice(-4);

// The key in use. Read from the database at most every 30 seconds for each running copy of the server.
// backup: may the AI fall back to the Netlify settings while this key is missing or refused. The master admin switches it.
// It can only be off while a key is stored: without a row in the safe there is nothing to run on, so the backup is on.
let cur = { key: "", backup: true, at: 0 };
export const current = () => cur.key;
export const backup = () => cur.backup || !cur.key;
export async function load(force = false) {
  if (!force && Date.now() - cur.at < 30000) return cur.key;
  try { const r = await one(`SELECT secret, backup FROM vault WHERE name = $1`, [NAME]); cur = { key: r ? open(r.secret) : "", backup: r ? r.backup : true, at: Date.now() }; }
  catch (e) { console.error("vault not readable", String(e && e.message).slice(0, 120)); }       // the last known key stays in use
  return cur.key;
}
export async function status() {
  const r = await one(`SELECT secret, backup, hint, set_by AS "by", set_at AS "at", checked_at AS "checked" FROM vault WHERE name = $1`, [NAME]);
  if (!r) return { set: false, backup: true };
  return { set: true, backup: r.backup || !open(r.secret), hint: r.hint, by: r.by, at: new Date(r.at).getTime(), checked: r.checked ? new Date(r.checked).getTime() : null, readable: !!open(r.secret) };
}
export async function store(key, by) {
  await q(`INSERT INTO vault (name, secret, hint, set_by, set_at, checked_at) VALUES ($1, $2, $3, $4, now(), now())
           ON CONFLICT (name) DO UPDATE SET secret = EXCLUDED.secret, hint = EXCLUDED.hint, set_by = EXCLUDED.set_by, set_at = now(), checked_at = now()`, [NAME, seal(key), hintOf(key), by]);
  cur = { key, backup: cur.backup, at: Date.now() }; await load(true);
}
export async function setBackup(on) { await q(`UPDATE vault SET backup = $2 WHERE name = $1`, [NAME, !!on]); await load(true); }
export async function remove() { await q(`DELETE FROM vault WHERE name = $1`, [NAME]); cur = { key: "", backup: true, at: Date.now() }; }
export const checkedNow = () => q(`UPDATE vault SET checked_at = now() WHERE name = $1`, [NAME]);

// Asks Claude whether it accepts the key. Listing the models costs nothing.
// ok: accepted. bad: refused, the key is wrong or switched off. Neither: Claude could not be reached.
export async function ask(key) {
  try {
    const r = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" }, signal: AbortSignal.timeout(9000) });
    if (r.ok) return { ok: true };
    if (r.status === 401 || r.status === 403) return { bad: true };
    return {};
  } catch { return {}; }
}
