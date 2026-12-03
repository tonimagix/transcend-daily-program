// One database connection for the whole function. Netlify sets it up by itself.
// Tests pass TC_LOCAL_DB so the same code runs against a local database.
import { getDatabase } from "@netlify/database";

let db;
export async function q(text, params = []) {
  if (!db) db = getDatabase(process.env.TC_LOCAL_DB ? { connectionString: process.env.TC_LOCAL_DB } : undefined);
  const res = await db.pool.query(text, params);
  return res.rows;
}
export const one = async (text, params) => (await q(text, params))[0] || null;
