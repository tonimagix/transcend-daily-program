// Where the ship is. The team pastes a Google Maps link or types an address, and this finds the point on the map, so the
// guest app can offer "Walk to the ship" and "Get an Uber" with the exact place.
//
//   a long Google Maps link    the point is in the link itself
//   a short link (maps.app.goo.gl) is followed to the long one. Only Google's own map addresses are ever opened
//   an address                 is looked up in OpenStreetMap's public search (Nominatim): no account, no key. It is asked
//                              only when a team member presses the button, never by a guest's phone
//
// The team sees the point on a map before it publishes. Nothing found means no Uber button, never a guess.
const HOSTS = /^(?:maps\.app\.goo\.gl|goo\.gl|(?:www\.|maps\.|consent\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2}))$/i;
let get = (url, o) => fetch(url, o);
export const setFetch = f => { get = f || ((url, o) => fetch(url, o)); };        // tests and the local copy answer for the outside world
const num = (a, b) => { const x = +a, y = +b; return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 90 && Math.abs(y) <= 180 && (x || y) ? x.toFixed(6).replace(/0+$/, "").replace(/\.$/, "") + "," + y.toFixed(6).replace(/0+$/, "").replace(/\.$/, "") : ""; };
const safe = s => { try { return decodeURIComponent(String(s).replace(/\+/g, " ")); } catch { return String(s); } };
// The point and the name a map link carries. The pin of a place (!3d..!4d..) comes before the middle of the screen (@..).
export function readLink(link) {
  let u; try { u = new URL(link); } catch { return { at: "", name: "" }; }
  const s = safe(u.href), P = k => u.searchParams.get(k) || "", pair = v => { const m = /^\s*(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/.exec(v); return m ? num(m[1], m[2]) : ""; };
  const pins = [...s.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)], pin = pins[pins.length - 1], mid = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(s);
  const asked = P("destination") || P("daddr") || P("q") || P("query"), seg = /\/maps\/(?:place|search)\/([^/@?]+)/.exec(u.pathname), raw = seg ? safe(seg[1]) : "";
  const at = (pin && num(pin[1], pin[2])) || pair(asked) || pair(raw) || pair(P("ll")) || (mid && num(mid[1], mid[2])) || "";
  const name = [raw, asked].find(x => x && !pair(x) && !/^\s*-?\d+°/.test(x)) || "";
  return { at, name: name.trim().slice(0, 160) };
}
async function follow(link) {
  let url = link;
  for (let i = 0; i < 6; i++) {
    const u = new URL(url); if (u.protocol !== "https:" || !HOSTS.test(u.hostname)) return url === link ? "" : url;
    if (/^consent\./.test(u.hostname)) { const c = u.searchParams.get("continue"); if (!c) return ""; url = c; continue; }
    if (readLink(url).at || (readLink(url).name && !/goo\.gl$/.test(u.hostname))) return url;
    const r = await get(url, { redirect: "manual", signal: AbortSignal.timeout(5000), headers: { "user-agent": "Mozilla/5.0" } }), to = r.headers.get("location");
    if (!to) return url; url = new URL(to, url).href;
  }
  return url;
}
async function lookup(address) {
  const r = await get("https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q: address, format: "jsonv2", limit: "1" }), { signal: AbortSignal.timeout(6000), headers: { "user-agent": "TranscendConnectDailyProgram/1.0 (www.dailyscheduleconnect.com)", "accept-language": "en" } });
  if (!r.ok) return ""; const j = await r.json(); return Array.isArray(j) && j[0] ? num(j[0].lat, j[0].lon) : "";
}
export async function findPlace({ link, address, port }) {
  let at = "", name = "", via = "";
  if (link) { try { const l = readLink(await follow(link) || link); at = l.at; name = l.name; via = at ? "link" : ""; } catch (e) { console.error("map link", e && e.message); } }
  // An address without its town would be looked for in the whole world.
  const full = a => (port && !a.toLowerCase().includes(port.toLowerCase()) ? a + ", " + port : a);
  if (!at && (address || name)) { try { at = await lookup(full(address || name)); if (!at && address && name) at = await lookup(full(name)); via = at ? "address" : ""; } catch (e) { console.error("address lookup", e && e.message); } }
  return { at, name, via };
}
