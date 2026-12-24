// Sign in, sessions and passwords.
// Passwords are stored as scrypt hashes. The session cookie holds a random token and the database keeps only its hash.
import { scrypt, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { q, one } from "./db.mjs";

const scryptP = promisify(scrypt);
const N = 16384, R = 8, P = 1, LEN = 32;
export const COOKIE = "tc_session";
const DAYS = 30;

export const sha = v => createHash("sha256").update(String(v)).digest("hex");
export const safeEqual = (a, b) => { const x = Buffer.from(sha(a)), y = Buffer.from(sha(b)); return timingSafeEqual(x, y); };

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scryptP(String(pw), salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}
export async function checkPassword(pw, stored) {
  const [alg, n, r, p, salt, key] = String(stored).split("$");
  if (alg !== "scrypt" || !key) return false;
  const want = Buffer.from(key, "base64");
  const got = await scryptP(String(pw), Buffer.from(salt, "base64"), want.length, { N: +n, r: +r, p: +p });
  return timingSafeEqual(want, got);
}
// A code a manager hands over. No look-alike characters, easy to read out loud.
export function tempCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = randomBytes(8);
  const s = [...b].map(x => abc[x % abc.length]).join("");
  return s.slice(0, 4) + "-" + s.slice(4);
}
export const passwordProblem = pw => {
  pw = String(pw ?? "");
  if (pw.length < 8) return "Use at least 8 characters.";
  if (pw.length > 200) return "That password is too long.";
  return "";
};

export async function startSession(userId) {
  const token = randomBytes(32).toString("base64url");
  await q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)`, [sha(token), userId, String(DAYS)]);
  await q(`DELETE FROM sessions WHERE expires_at < now()`);
  return token;
}
export const cookieFor = (req, token) => {
  const secure = new URL(req.url).protocol === "https:" ? " Secure;" : "";
  return token
    ? `${COOKIE}=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${DAYS * 86400}`
    : `${COOKIE}=; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=0`;
};
export const tokenOf = req => {
  const m = /(?:^|;\s*)tc_session=([^;]+)/.exec(req.headers.get("cookie") || "");
  return m ? m[1] : "";
};
// The signed-in person for this request, or null. The access level is read fresh every time, so a change applies at once.
export async function currentUser(req) {
  const token = tokenOf(req);
  if (!token) return null;
  return one(`SELECT u.id, u.email, u.name, u.role, u.master, u.ships, u.must_change AS "mustChange"
              FROM sessions s JOIN users u ON u.id = s.user_id
              WHERE s.token = $1 AND s.expires_at > now() AND u.active`, [sha(token)]);
}
export const publicUser = u => u && ({ id: String(u.id), email: u.email, name: u.name, role: u.role, master: u.role === "admin" && u.master === true, ships: Array.isArray(u.ships) ? u.ships : [], mustChange: !!u.mustChange });
