/* Reading an Event Order (Excel, .xlsx) in the browser. Loaded by the team workspace only when a file is chosen.

   The file is opened here, on the computer of the person who chose it. It is never uploaded. Only two kinds of tabs are
   read: the Itinerary and the Day tabs. A tab with guests on it (Manifest, Rooming List, Profiles) is never opened.

   What is read is copied exactly: dates, ports, times, venues, titles. Nothing is corrected here and nothing is made up.
   Where the file disagrees with itself, the difference is put on a list for the team to look at. */
(function(){
"use strict";
const dec = new TextDecoder("utf-8"), z2 = n => String(n).padStart(2, "0");
/* ---------- an .xlsx file is a zip archive of small text files ---------- */
async function inflate(bytes){ const ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter(); w.write(bytes).catch(() => {}); w.close().catch(() => {}); return new Uint8Array(await new Response(ds.readable).arrayBuffer()); }
function entries(buf){
  const v = new DataView(buf), n = buf.byteLength; let e = -1;
  for (let i = n - 22; i >= Math.max(0, n - 66000); i--) if (v.getUint32(i, true) === 0x06054b50){ e = i; break; }
  if (e < 0) throw new Error("not-xlsx");
  const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const out = {};
  for (let k = 0; k < count && p + 46 <= n; k++){
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    out[dec.decode(new Uint8Array(buf, p + 46, nl))] = {method, size, at}; p += 46 + nl + xl + cl;
  }
  return out;
}
async function fileText(buf, list, name){
  const f = list[name]; if (!f) return null; const v = new DataView(buf);
  if (v.getUint32(f.at, true) !== 0x04034b50) throw new Error("not-xlsx");
  const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = new Uint8Array(buf, start, f.size);
  if (f.method !== 0 && f.method !== 8) throw new Error("not-xlsx");
  return dec.decode(f.method === 8 ? await inflate(raw) : raw);
}
const xml = t => new DOMParser().parseFromString(t, "application/xml");
const all = (node, tag) => [...node.getElementsByTagName(tag)];
/* ---------- which cells hold a date or a time: Excel stores both as a number and only the format tells ---------- */
function dateStyles(doc){
  const custom = {}; for (const f of all(doc, "numFmt")) custom[f.getAttribute("numFmtId")] = f.getAttribute("formatCode") || "";
  const xfs = doc.getElementsByTagName("cellXfs")[0], out = [];
  for (const xf of xfs ? all(xfs, "xf") : []){ const id = +xf.getAttribute("numFmtId") || 0, code = custom[id];
    out.push(code !== undefined ? /[dmyhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")) && !/^general$/i.test(code) : (id >= 14 && id <= 22) || (id >= 45 && id <= 47)); }
  return out;
}
/* A number that stands for a moment: the whole part is the day, the fraction is the time of day. */
function moment(n, d1904){
  const day = Math.floor(n + 1e-9), mins = Math.round((n - day) * 1440), hm = z2(Math.floor(mins / 60) % 24) + ":" + z2(mins % 60);
  if (day < 61) return hm;                                                    /* a time on its own. Midnight at the end of an evening is stored as one whole day */
  const d = new Date(Date.UTC(1899, 11, 30) + (day + (d1904 ? 1462 : 0)) * 864e5), iso = d.getUTCFullYear() + "-" + z2(d.getUTCMonth() + 1) + "-" + z2(d.getUTCDate());
  return mins ? iso + " " + hm : iso;
}
const colOf = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; };
function rowsOf(doc, strings, isDate, d1904){
  const rows = [];
  for (const r of all(doc, "row")){ const row = [];
    for (const c of all(r, "c")){ const i = colOf(c.getAttribute("r") || ""), t = c.getAttribute("t"), vEl = c.getElementsByTagName("v")[0], v = vEl ? vEl.textContent : ""; let text = "";
      if (t === "s") text = strings[+v] || "";
      else if (t === "inlineStr") text = all(c, "t").map(x => x.textContent).join("");
      else if (t === "str" || t === "e") text = t === "e" ? "" : v;
      else if (t === "b") text = v === "1" ? "TRUE" : "FALSE";
      else if (v !== ""){ const num = Number(v); text = Number.isFinite(num) && isDate[+c.getAttribute("s") || 0] && num >= 0 && num < 80000 ? moment(num, d1904) : String(Number.isFinite(num) ? Math.round(num * 1e6) / 1e6 : v); }
      text = text.replace(/\s+/g, " ").trim(); if (i >= 0 && i < 60 && text) row[i] = text; }
    if (row.length) rows[(+r.getAttribute("r") || rows.length + 1) - 1] = Array.from(row, x => x || "");
  }
  return Array.from(rows, x => x || []);
}
/* ---------- the tabs ---------- */
const NEVER = /manifest|rooming|profile|guest|passenger|crew|contact|cabin|stateroom/i;      /* tabs with people on them are never opened */
const kindOf = name => NEVER.test(name) ? "" : /^\s*day\s*\d+/i.test(name) ? "day" : /itinerar/i.test(name) ? "itinerary" : "";
async function open(file){
  if (typeof DecompressionStream !== "function") throw new Error("old-browser");
  if (/\.xls$/i.test(file.name || "")) throw new Error("old-format");
  const buf = await file.arrayBuffer(); let list; try { list = entries(buf); } catch(e){ throw new Error("not-xlsx"); }
  const wbText = await fileText(buf, list, "xl/workbook.xml"); if (!wbText) throw new Error("not-xlsx");
  const wb = xml(wbText), rels = xml(await fileText(buf, list, "xl/_rels/workbook.xml.rels") || "<x/>"), target = {};
  for (const r of all(rels, "Relationship")) target[r.getAttribute("Id")] = r.getAttribute("Target") || "";
  const pr = wb.getElementsByTagName("workbookPr")[0], d1904 = !!pr && /^(1|true)$/.test(pr.getAttribute("date1904") || "");
  const tabs = all(wb, "sheet").map(s => { const t = target[s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")] || "";
    return {name:s.getAttribute("name") || "", hidden:(s.getAttribute("state") || "visible") !== "visible", path:t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, "")}; });
  for (const t of tabs) t.kind = t.hidden ? "" : kindOf(t.name);
  let strings = null, isDate = null;
  /* Only the tabs that are needed are unpacked, and only when they are asked for. */
  async function rows(tab){
    if (!strings){ const st = await fileText(buf, list, "xl/sharedStrings.xml"); strings = st ? all(xml(st), "si").map(si => all(si, "t").filter(t => t.parentNode.nodeName !== "rPh").map(t => t.textContent).join("")) : [];
      const sy = await fileText(buf, list, "xl/styles.xml"); isDate = sy ? dateStyles(xml(sy)) : []; }
    const t = await fileText(buf, list, tab.path); if (!t) return [];
    return rowsOf(xml(t), strings, isDate, d1904);
  }
  return {tabs, rows};
}
/* ---------- what the tabs say ---------- */
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/, ISO = /^(\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})?$/;
/* A time as the file gives it: a time cell ("08:00"), or typed as text ("0800", "8:00", "8:00 AM", "16.30"). Anything else is not a time. */
function timeOf(v){
  const s = String(v || "").trim(); let m = TIME.exec(s); if (m) return z2(+m[1]) + ":" + m[2];
  m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(s); if (m) return m[2];
  m = /^([01]\d|2[0-3])([0-5]\d)$/.exec(s); if (m) return m[1] + ":" + m[2];
  m = /^(\d{1,2})[:.]([0-5]\d)\s*([ap])\.?m\.?$/i.exec(s) || /^(\d{1,2})()\s*([ap])\.?m\.?$/i.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 12) return z2((+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0)) + ":" + (m[2] || "00");
  m = /^([01]?\d|2[0-3])\.([0-5]\d)$/.exec(s); if (m) return z2(+m[1]) + ":" + m[2];
  return "";
}
const norm = v => String(v || "").toLowerCase().replace(/[^a-z]/g, "");
const headRow = (rows, need) => { for (let r = 0; r < Math.min(rows.length, 60); r++){ const cells = (rows[r] || []).map(norm), at = {}; let ok = true;
    for (const [key, names] of Object.entries(need)){ const c = cells.findIndex(x => names.includes(x)); if (c < 0 && !names.includes("?")) ok = false; at[key] = c; }
    if (ok) return {r, at}; } return null; };
/* The Itinerary tab: one line per port call. */
function itinerary(rows){
  const h = headRow(rows, {date:["date"], port:["port", "city", "location"], arrive:["arrive", "arrival", "arr", "?"], depart:["depart", "departure", "dep", "?"]}); if (!h) return null;
  const calls = [];
  for (let r = h.r + 1; r < rows.length; r++){ const row = rows[r] || [], d = ISO.exec(row[h.at.date] || ""), port = (row[h.at.port] || "").trim(); if (!d || !port) { if (calls.length && !row.some(Boolean)) break; continue; }
    calls.push({date:d[1], port, arrive:h.at.arrive >= 0 ? timeOf(row[h.at.arrive]) : "", depart:h.at.depart >= 0 ? timeOf(row[h.at.depart]) : "", line:r + 1}); }
  return calls.length ? calls : null;
}
/* A Day tab: a few facts at the top (PORT, ARRIVE, DEPART), then the agenda: START, END, VENUE, EVENT/ITEM, NOTES. */
function day(rows){
  const facts = {};
  for (let r = 0; r < Math.min(rows.length, 30); r++){ const row = rows[r] || [];
    for (let c = 0; c < row.length - 1; c++){ const k = norm(row[c]), val = row.slice(c + 1).find(Boolean) || "";
      if (/^port$/.test(k) && !facts.port) facts.port = val; else if (/^(arrive|arrival)$/.test(k) && !("arrive" in facts)) facts.arrive = val; else if (/^(depart|departure)$/.test(k) && !("depart" in facts)) facts.depart = val;
      else if (/^(allaboard|aboard|backonboard)$/.test(k) && !("aboard" in facts)) facts.aboard = val; else if (/^date$/.test(k) && !facts.date) facts.date = val; } }
  const h = headRow(rows, {start:["start", "starttime", "time", "from"], end:["end", "endtime", "to", "until", "?"], venue:["venue", "location", "where", "place", "?"], title:["eventitem", "event", "item", "activity", "description", "program"], notes:["notes", "note", "remarks", "comments", "?"]});
  if (!h) return {facts, items:null};
  const items = [];
  for (let r = h.r + 1; r < rows.length; r++){ const row = rows[r] || [], title = (row[h.at.title] || "").trim(); if (!title) continue;
    items.push({t:timeOf(row[h.at.start]), tRaw:row[h.at.start] || "", e:h.at.end >= 0 ? timeOf(row[h.at.end]) : "", eRaw:h.at.end >= 0 ? row[h.at.end] || "" : "", venue:h.at.venue >= 0 ? (row[h.at.venue] || "").trim() : "", title, notes:h.at.notes >= 0 ? (row[h.at.notes] || "").trim() : "", line:r + 1}); }
  return {facts, items};
}
window.TCEO = {open, itinerary, day, timeOf, kindOf};
})();
