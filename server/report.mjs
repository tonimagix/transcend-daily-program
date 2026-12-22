// Official reports as PDF, in the look of the site and the brand: Midnight Blue and Butter Yellow, Georgia for titles with an italic
// accent, Calibri for everything else, never bold, hairlines instead of boxes. The files carry the open twins of both, Gelasio and Carlito.
//
// A report is made by the server from what is in the database at that moment. It carries a number, who issued it and
// when, and the fingerprint (SHA-256) of the data it was made from. The fingerprint of the finished file is taken by
// the caller and kept in the register, because a file cannot carry its own fingerprint.
import { PDFDocument, rgb, setCharacterSpacing } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import * as assets from "./report-assets.mjs";

const NAVY = rgb(8 / 255, 26 / 255, 61 / 255), INK = NAVY, GREY = rgb(95 / 255, 99 / 255, 104 / 255), TAUPE = rgb(119 / 255, 94 / 255, 57 / 255),
  BUTTER = rgb(248 / 255, 224 / 255, 146 / 255), LINE = rgb(216 / 255, 218 / 255, 222 / 255), TRACK = rgb(228 / 255, 230 / 255, 233 / 255), RED = rgb(140 / 255, 36 / 255, 23 / 255), GREEN = rgb(37 / 255, 107 / 255, 76 / 255);
const W = 595.28, H = 841.89, M = 46, CW = W - 2 * M, FOOT = 58;
const STAR = "M5 0 L6.47 3.35 L10 3.82 L7.35 6.3 L8.09 9.9 L5 8.1 L1.91 9.9 L2.65 6.3 L0 3.82 L3.53 3.35 Z";
const bytes = b64 => Uint8Array.from(Buffer.from(b64, "base64"));
const fmtTime = hm => { const [h, m] = String(hm).split(":").map(Number); return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM"); };
const dayText = iso => new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
export const whenText = local => (local ? dayText(local) + ", " + fmtTime(local.slice(11, 16)) : "");
const signed = v => (v > 0 ? "+" : "") + v;

// One document being written: a cursor that moves down the page, and a new page when the next piece does not fit.
async function open(meta) {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
  const F = {}; for (const k of ["m400", "m400i", "p400", "p400i"]) F[k] = await doc.embedFont(bytes(assets[k]), { subset: true });
  F.m500 = F.m600 = F.m400;      // the brand has no bold: every weight is the regular letter
  const logo = await doc.embedPng(bytes(assets.logo));
  const sets = {}; const has = (f, cp) => (sets[f] ||= new Set(F[f].getCharacterSet())).has(cp);
  // Guests write the comments. A character the typeface does not have (an emoji, say) is left out, so the file can always be made.
  const clean = (f, t) => { let o = ""; for (const ch of String(t ?? "").replace(/\s+/g, " ")) o += has(f, ch.codePointAt(0)) ? ch : ""; return o.replace(/ {2,}/g, " ").trim(); };
  const d = { doc, F, logo, clean, pages: [], page: null, y: 0, meta };
  const Z = f => (f[0] === "m" ? 1.1 : 1);      // Calibri is a small letter, so it is set a little larger
  d.width = (t, f, size, sp = 0) => F[f].widthOfTextAtSize(t, size * Z(f)) + sp * Math.max(0, [...t].length - 1);
  d.newPage = () => { d.page = doc.addPage([W, H]); d.pages.push(d.page); d.y = H - M; };
  d.need = h => { if (d.y - h < FOOT) { d.newPage(); d.y = H - M - 6; return true; } return false; };
  d.put = (t, x, y, f, size, color = INK, sp = 0) => { if (!t) return; if (sp) d.page.pushOperators(setCharacterSpacing(sp)); d.page.drawText(t, { x, y, size: size * Z(f), font: F[f], color }); if (sp) d.page.pushOperators(setCharacterSpacing(0)); };
  d.right = (t, xr, y, f, size, color = INK, sp = 0) => d.put(t, xr - d.width(t, f, size, sp), y, f, size, color, sp);
  // What a guest wrote stands in the italic of the titles, and in Calibri's italic when it has letters the first one lacks (Greek, Cyrillic).
  d.hand = t => (clean("p400i", t).length < clean("m400i", t).length ? "m400i" : "p400i");
  // Words are broken into lines that fit. A single word that is too long is cut.
  d.wrap = (t, f, size, max) => { const out = []; let line = "";
    for (let w of clean(f, t).split(" ")) { while (d.width(w, f, size) > max) { let k = w.length; while (k > 1 && d.width(w.slice(0, k), f, size) > max) k--; if (line) { out.push(line); line = ""; } out.push(w.slice(0, k)); w = w.slice(k); }
      const next = line ? line + " " + w : w; if (d.width(next, f, size) <= max) line = next; else { out.push(line); line = w; } }
    if (line) out.push(line); return out; };
  d.para = (t, o = {}) => { const f = o.font || "m400", size = o.size || 10, lh = o.lh || size * 1.45, x = o.x ?? M, max = o.max || CW - (x - M);
    for (const line of d.wrap(t, f, size, max)) { d.need(lh); d.put(line, x, d.y - size, f, size, o.color || INK); d.y -= lh; } };
  d.caps = (t, x, y, color = GREY, size = 7) => d.put(clean("m600", t).toUpperCase(), x, y, "m600", size, color, 0.9);
  d.rule = (y, color = LINE, x0 = M, x1 = W - M, thick = 0.6) => d.page.drawLine({ start: { x: x0, y }, end: { x: x1, y }, thickness: thick, color });
  d.gap = h => { d.y -= h; };
  // A section heading the way the site sets them: a plain word and an italic one in taupe.
  d.h2 = (a, b, room = 118) => { d.need(room); d.y -= d.y > H - M - 10 ? 4 : 26; const s = 19, ta = clean("p400", a) + " "; d.put(ta, M, d.y - s, "p400", s, NAVY); d.put(clean("p400i", b), M + d.width(ta, "p400", s), d.y - s, "p400i", s, TAUPE); d.y -= s + 12; d.rule(d.y); };
  // One line of a bar chart: name, bar, number.
  d.bar = (label, v, max, value, note) => { d.need(24); const y = d.y - 15, bx = M + 190, bw = 190;
    d.put(d.wrap(label, "m400", 9.5, 180)[0] || "", M, y, "m400", 9.5);
    d.page.drawRectangle({ x: bx, y: y + 1.5, width: bw, height: 3.4, color: TRACK });
    if (max > 0 && v > 0) d.page.drawRectangle({ x: bx, y: y + 1.5, width: Math.max(1.2, Math.min(1, v / max) * bw), height: 3.4, color: NAVY });
    const nw = note ? d.width(note, "m400", 7.5) + 5 : 0; if (note) d.right(note, W - M, y, "m400", 7.5, GREY); d.right(value, W - M - nw, y - 1, "p400", 12.5, NAVY);
    d.y -= 24; d.rule(d.y); };
  d.stars = (n, x, y) => { for (let i = 0; i < 5; i++) d.page.drawSvgPath(STAR, { x: x + i * 9.2, y: y + 7.4, scale: 0.74, color: i < n ? NAVY : undefined, borderColor: NAVY, borderWidth: i < n ? 0 : 0.7 }); return x + 5 * 9.2 + 6; };
  d.newPage();
  return d;
}

// The top of the first page: the butter band with the logo, what kind of report this is, the cruise.
function head(d, kindLabel, title, accent, c) {
  const p = d.page; p.drawRectangle({ x: 0, y: H - 70, width: W, height: 70, color: BUTTER });
  const lh = 21, lw = d.logo.width / d.logo.height * lh; p.drawImage(d.logo, { x: M, y: H - 70 + (70 - lh) / 2, width: lw, height: lh });
  const top = H - 30; d.right("OFFICIAL REPORT", W - M, top, "m600", 7.5, NAVY, 1); d.right(d.meta.number, W - M, top - 14, "m500", 9.5, NAVY);
  d.y = H - 70 - 30; d.caps(kindLabel, M, d.y, GREY, 7.5); d.y -= 12;
  const s = 27, ta = d.clean("p400", title) + " ", w1 = d.width(ta, "p400", s), w2 = d.width(d.clean("p400i", accent), "p400i", s);
  if (w1 + w2 <= CW) { d.put(ta, M, d.y - s, "p400", s, NAVY); d.put(d.clean("p400i", accent), M + w1, d.y - s, "p400i", s, TAUPE); d.y -= s + 8; }
  else { d.put(ta.trim(), M, d.y - s, "p400", s, NAVY); d.y -= s + 4; d.put(d.clean("p400i", accent), M, d.y - s, "p400i", s, TAUPE); d.y -= s + 8; }
  // the cruise, as a short list of facts
  d.y -= 10; d.rule(d.y);
  const rows = [["Cruise", c.title || c.sid], ...(c.name ? [["Internal name", c.name]] : []), ["Period, ship time", c.a ? `${whenText(c.a)} to ${whenText(c.b)}` : "No dates set"],
    ["Ports", (c.ports || []).filter(Boolean).join(", ") || "None yet"], ["Guests on board", c.guests === null || c.guests === undefined ? "Not set" : String(c.guests)]];
  for (const [k, v] of rows) { const lines = d.wrap(v, "m500", 9.5, CW - 130); d.need(8 + lines.length * 13); d.caps(k, M, d.y - 14); lines.forEach((ln, i) => d.put(ln, M + 130, d.y - 14.5 - i * 13, "m500", 9.5)); d.y -= 9 + lines.length * 13; d.rule(d.y); }
}
// The five headline numbers in one row, with hairlines between them.
function facts(d, list) {
  d.y -= 16; d.need(62); const top = d.y, n = list.length, w = CW / n; d.rule(top);
  list.forEach(([label, value, note, warn], i) => { const x = M + i * w + (i ? 10 : 0); if (i) d.page.drawLine({ start: { x: M + i * w, y: top }, end: { x: M + i * w, y: top - 56 }, thickness: 0.6, color: LINE });
    d.caps(label, x, top - 15, GREY, 6.6); d.put(String(value), x, top - 41, "p400", 21, warn ? RED : NAVY); if (note) d.put(d.clean("m400", note), x + d.width(String(value), "p400", 21) + 5, top - 41, "m400", 7.5, GREY); });
  d.y = top - 56; d.rule(d.y);
}
// Cruise by cruise: one line per cruise, in the order they sailed.
function compare(d, list, cols, sid) {
  if (!list.length) return;
  d.h2("Cruise by", "cruise");
  const nw = cols.length > 6 ? 126 : 168, x0 = M + nw, cw = (CW - nw) / cols.length;      // seven columns of numbers: the name gets a little less room
  // A column name that is wider than its column goes on two lines, broken at its hyphen ("MID-" over "CRUISE").
  const hs = cols.length > 6 ? 6 : 6.4, heads = cols.map(c => { const t = c[0].toUpperCase(), k = t.indexOf("-"); return d.width(t, "m600", hs, 0.7) > cw - 8 && k > 0 ? [t.slice(0, k + 1), t.slice(k + 1)] : [t]; }), two = heads.some(h => h.length > 1) ? 8 : 0;
  d.need(22 + two); d.y -= two; heads.forEach((h, i) => h.forEach((ln, k) => d.right(ln, x0 + (i + 1) * cw, d.y - 13 + (h.length - 1 - k) * 8, "m600", hs, GREY, 0.7))); d.caps("Cruise", M, d.y - 13, GREY, 6.4); d.y -= 20; d.rule(d.y, INK, M, W - M, 0.7);
  for (const c of list) { const name = d.wrap(c.name || c.title || c.sid, "m500", 9.5, nw - 8), sub = c.a ? `${dayText(c.a)} to ${dayText(c.b)}` : ""; d.need(18 + name.length * 12.5);
    if (c.sid === sid) d.page.drawRectangle({ x: M - 7, y: d.y - (14 + name.length * 12.5), width: 2, height: 10 + name.length * 12.5, color: NAVY });
    name.forEach((ln, i) => d.put(ln, M, d.y - 14 - i * 12.5, "m500", 9.5)); if (sub) d.put(sub, M, d.y - 14 - name.length * 12.5 + 1.5, "m400", 7.5, GREY);
    cols.forEach((col, i) => d.right(col[1](c), x0 + (i + 1) * cw, d.y - 15, "p400", 11.5, NAVY));
    d.y -= 20 + name.length * 12.5; d.rule(d.y); }
}
// The small print every page carries, and the page numbers. Written last, when the number of pages is known.
function finish(d, kindLabel) {
  const n = d.pages.length;
  d.pages.forEach((p, i) => { d.page = p; d.rule(FOOT - 12); d.put(d.clean("m500", `Report ${d.meta.number}. ${kindLabel}. ${d.meta.cruise}`), M, FOOT - 25, "m500", 7.2, INK); d.right(`Page ${i + 1} of ${n}`, W - M, FOOT - 25, "m500", 7.2, INK);
    d.put(d.clean("m400", `Issued ${d.meta.issuedText} ship time by ${d.meta.by}. Data fingerprint SHA-256 ${d.meta.dataHash}`), M, FOOT - 36, "m400", 5.9, GREY); });
}
function closing(d, notes) {
  // The last two sections stay together, so the report never ends on a page with three lines on it.
  const check = "Open the team workspace, go to KPI (Feedback for the ship team) or Insights, choose Check a report and select this file. The workspace takes the fingerprint (SHA-256) of the file and looks it up in the register. If the file is the one that was issued, it says so and shows who issued it and when. If a single character was changed, it says the file is not in the register.";
  const lh = 8.8 * 1.45, lines = t => d.wrap(t, "m400", 8.8, CW).length;
  d.need(2 * 58 + notes.reduce((h, t) => h + 7 + lines(t) * lh, 0) + 7 + lines(check) * lh + 5 + lh + 4);
  d.h2("About this", "report", 0);
  for (const t of notes) { d.gap(7); d.para(t, { size: 8.8, color: GREY }); }
  d.h2("How to check", "this report", 0);
  d.gap(7); d.para(check, { size: 8.8, color: GREY });
  d.gap(5); d.para(`Report ${d.meta.number}, issued ${d.meta.issuedText} ship time by ${d.meta.by}.`, { size: 8.8, font: "m500" });
}
async function save(d, title) {
  d.doc.setTitle(title); d.doc.setAuthor(d.meta.by); d.doc.setSubject(d.meta.cruise); { const by = (d.meta.ship || "Transcend Connect") + " daily program"; d.doc.setCreator(by); d.doc.setProducer(by); }
  d.doc.setCreationDate(new Date(d.meta.issuedAt)); d.doc.setModificationDate(new Date(d.meta.issuedAt));
  return d.doc.save();
}

// The low answers of one survey belong to one guest: one follow up, with every low area and the guest's comment.
function together(lows, rows) {
  const out = [], seen = new Map();
  for (const f of lows) { if (!f.set) { out.push(f); continue; } const s = seen.get(f.set); if (s) { s.low.push(f); if (!f.handledAt) s.handledAt = null; continue; }
    const g = { ...f, kind: "set", low: [f], text: [...rows.filter(x => x.set === f.set && x.kind === "survey" && x.text).map(x => x.topic + ": " + x.text), (rows.find(x => x.set === f.set && x.kind === "rating") || {}).text].filter(Boolean).join(" ") }; seen.set(f.set, g); out.push(g); }
  return out;
}
/* ---------- Guest feedback: how the cruise was rated, every low rating and what was done, every comment ---------- */
const WORDS = { 5: "Very much", 4: "Yes", 3: "It is okay", 2: "Not really", 1: "Not at all" };   // the five answers to "Are you enjoying your journey?"
export async function feedbackReport(meta, c, rows, all, part = null) {
  // Star ratings, the recommend question, the mid-cruise question ("Are you enjoying your journey?", 1 to 5) and the survey at the
  // end of the cruise. The overall rating of a survey is a star rating (it carries "set"), its six areas have their own section.
  const d = await open(meta), rat = rows.filter(f => f.kind === "rating"), sur = rows.filter(f => f.kind === "survey"), whole = rat.filter(f => f.set), quick = rat.filter(f => !f.set), rec = rows.filter(f => f.kind === "recommend"), pul = rows.filter(f => f.kind === "pulse"), n = rat.length;
  const avg = n ? rat.reduce((s, f) => s + f.rating, 0) / n : 0, happy = rat.filter(f => f.rating >= 4).length, lows = together([...rat, ...sur].filter(f => f.rating <= 2), rows), handled = lows.filter(f => f.handledAt);
  const nps = rec.length ? Math.round((rec.filter(f => f.rating >= 9).length - rec.filter(f => f.rating <= 6).length) / rec.length * 100) : null;
  head(d, "Guest feedback report", n ? "Guests rated this cruise" : "No ratings for", n ? avg.toFixed(1) + " of 5" : "this cruise", c);
  d.gap(14); d.para(n ? `${n} ${n === 1 ? "rating" : "ratings"}${c.guests ? " from " + c.guests + " guests on board" : ""}. ${Math.round(happy / n * 100)}% gave 4 or 5 stars. ${lows.length ? `${lows.length} low ${lows.length === 1 ? "rating" : "ratings"}, ${handled.length} handled.` : "No low ratings."}`
    : pul.length ? "No guest sent a star rating between the start of this cruise and the moment this report was issued. The answers to the mid-cruise question are below."
    : "No guest sent a rating between the start of this cruise and the moment this report was issued.", { font: "p400i", size: 12.5, lh: 18, color: NAVY });
  facts(d, [["Satisfaction", n ? Math.round(happy / n * 100) + "%" : "n/a", "4 or 5 stars"], ["Average rating", n ? avg.toFixed(1) : "n/a", "of 5"], ["Recommend score", nps === null ? "n/a" : signed(nps), rec.length + (rec.length === 1 ? " answer" : " answers")],
    ["Ratings received", String(n), c.guests && n ? (n / c.guests).toFixed(1) + " per guest" : ""], ["Low ratings", String(lows.length), handled.length + " handled", lows.length > handled.length]]);
  // Everything side by side, in the order guests are asked, and all of it together (every answer here is 1 to 5).
  if (n || pul.length) { const pn = pul.length, ps = pul.reduce((s, f) => s + f.rating, 0), tot = n + pn;
    const mean = l => (l.length ? (l.reduce((s, f) => s + f.rating, 0) / l.length).toFixed(1) : "n/a");
    facts(d, [["Quick feedback", mean(quick), quick.length + (quick.length === 1 ? " rating" : " ratings")], ["Mid-cruise question", mean(pul), pn + (pn === 1 ? " answer" : " answers")], ["End of cruise survey", mean(whole), whole.length + (whole.length === 1 ? " guest" : " guests")],
      ["Combined result", ((avg * n + ps) / tot).toFixed(1), "of 5, from " + tot]]); }
  // Who took part: only for a cruise with a guest list, where every guest signs in. Numbers only, never a name.
  if (part && part.guests) { const pc = v => Math.round(v / part.guests * 100) + "%";
    facts(d, [["On the guest list", String(part.guests), "guests"], ["Signed in", String(part.in), pc(part.in)], ["Mid-cruise done", String(part.mid), pc(part.mid)], ["Survey done", String(part.end), pc(part.end)]]); }
  if (whole.length) {
    const wn = whole.length, m = new Map(); for (const f of sur) { const v = m.get(f.topic) || { s: 0, n: 0 }; v.s += f.rating; v.n++; m.set(f.topic, v); }
    d.h2("End of cruise", "survey");
    d.gap(8); d.para(`${wn} ${wn === 1 ? "guest" : "guests"} answered the survey in the last days of the cruise${c.guests ? `, ${Math.round(wn / c.guests * 100)}% of ${c.guests} on board` : ""}. They rate the cruise overall ${(whole.reduce((s, f) => s + f.rating, 0) / wn).toFixed(1)} of 5.${m.size ? " The areas they rated:" : ""}`, { size: 9.5, lh: 14 });
    d.gap(4); [...m].sort((a, b) => b[1].s / b[1].n - a[1].s / a[1].n).forEach(([t, v]) => d.bar(t, v.s / v.n, 5, (v.s / v.n).toFixed(1), v.n + (v.n === 1 ? " guest" : " guests")));
  }
  if (n) {
    const by = (key, list = rat) => { const m = new Map(); for (const f of list) { const k = key(f); if (k === null) continue; const v = m.get(k) || { s: 0, n: 0 }; v.s += f.rating; v.n++; m.set(k, v); } return m; };
    if (quick.length) d.h2("Quick", "feedback"); [...by(f => f.topic || "No department", quick)].sort((a, b) => b[1].s / b[1].n - a[1].s / a[1].n).forEach(([t, v]) => d.bar(t, v.s / v.n, 5, (v.s / v.n).toFixed(1), v.n + (v.n === 1 ? " rating" : " ratings")));
    d.h2("How guests", "rated"); const dist = [5, 4, 3, 2, 1].map(r => [r, rat.filter(f => f.rating === r).length]), mx = Math.max(1, ...dist.map(x => x[1])); dist.forEach(([r, k]) => d.bar(r + (r === 1 ? " star" : " stars"), k, mx, String(k), Math.round(k / n * 100) + "%"));
    d.h2("Day by", "day"); [...by(f => (Number.isInteger(f.day) && f.day > 0 ? f.day : null))].sort((a, b) => a[0] - b[0]).forEach(([day, v]) => d.bar(`Day ${day}${c.ports && c.ports[day - 1] ? ", " + c.ports[day - 1] : ""}`, v.s / v.n, 5, (v.s / v.n).toFixed(1), v.n + (v.n === 1 ? " rating" : " ratings")));
  }
  if (pul.length) {
    const pn = pul.length, pavg = pul.reduce((s, f) => s + f.rating, 0) / pn, ph = pul.filter(f => f.rating >= 4).length, pl = pul.filter(f => f.rating <= 2), words = WORDS;
    d.h2("Mid-cruise", "question");
    d.gap(8); d.para(`"Are you enjoying your journey?" was asked in the middle of the cruise. A phone that did not answer was asked again on the next days. ${pn} ${pn === 1 ? "guest" : "guests"} answered${c.guests ? ", of " + c.guests + " on board" : ""}. The average is ${pavg.toFixed(1)} of 5, and ${Math.round(ph / pn * 100)}% answered Yes or Very much.${pl.length ? ` ${pl.length} low ${pl.length === 1 ? "answer" : "answers"}, ${pl.filter(f => f.handledAt).length} handled.` : ""}`, { size: 9.5, lh: 14 });
    d.gap(4); const dist = [5, 4, 3, 2, 1].map(r => [r, pul.filter(f => f.rating === r).length]), mx = Math.max(1, ...dist.map(x => x[1])); dist.forEach(([r, k]) => d.bar(words[r], k, mx, String(k), Math.round(k / pn * 100) + "%"));
  }
  const at = ts => whenText(meta.local(ts));
  const item = (f, follow) => { const hf = d.hand(f.text || ""), text = d.wrap(f.text || "", hf, 10.8, CW), note = follow ? (f.handledAt ? `Handled by ${f.handledBy || "the team"}, ${at(f.handledAt)}${f.handledNote ? ". " + f.handledNote : ""}` : "Not handled when this report was issued.") : "", nl = note ? d.wrap(note, "m400", 8.2, CW) : [];
    /* a long comment runs on to the next page */ d.need(20 + Math.min(text.length, 8) * 15 + nl.length * 12 + 8); const y = d.y - 15, pulse = f.kind === "pulse", set = f.kind === "set", mark = set ? "Survey" : `${Math.round(f.rating)} of 5`;
    // a star rating shows its stars. An answer to the mid-cruise question is not a star rating: it shows its number and its word.
    const x = pulse || set ? (d.caps(mark, M, y + 1, NAVY, 6.8), M + d.width(d.clean("m600", mark).toUpperCase(), "m600", 6.8, 0.9) + 8) : d.stars(Math.round(f.rating), M, y);
    d.caps(pulse ? `Mid-cruise question, ${WORDS[Math.round(f.rating)] || ""}` : set ? f.low.map(x => `${x.topic === "The whole cruise" ? "Overall" : x.topic} ${x.rating}`).join(", ") + " of 5" : f.set ? "End of cruise survey" : f.topic || "No department", x + 2, y + 1, INK, 6.8); d.right(d.clean("m400", `Day ${f.day || "?"}${f.port ? ", " + f.port : ""}, ${at(f.ts)}`), W - M, y + 1, "m400", 7.3, GREY); d.y -= 22;
    text.forEach((ln, i) => { if (i >= 8) d.need(15 + (i === text.length - 1 ? nl.length * 12 + 8 : 0)); d.put(ln, M, d.y - 10.8, hf, 10.8, INK); d.y -= 15; });
    nl.forEach((ln, i) => { d.put(ln, M, d.y - 9, "m400", 8.2, f.handledAt ? GREEN : RED); d.y -= 12; });
    d.y -= 6; d.rule(d.y); };
  const follow = [...lows, ...pul.filter(f => f.rating <= 2)];       // a low answer to the mid-cruise question is followed up like a low rating
  if (follow.length) { d.h2("Follow up on", "low ratings"); follow.sort((a, b) => a.ts - b.ts).forEach(f => item(f, true)); }
  const said = [...rat, ...pul].filter(f => f.text && f.rating > 2 && !lows.some(l => l.set && l.set === f.set)).sort((a, b) => a.ts - b.ts);
  if (said.length) { d.h2("Every other", "comment"); said.forEach(f => item(f, false)); }
  compare(d, all.filter(x => x.n || x.rn || x.pn || x.sid === c.sid), [["Ratings", x => String(x.n)], ["Average", x => (x.n ? x.avg.toFixed(1) : "n/a")], ["Satisfied", x => (x.n ? Math.round(x.happy / x.n * 100) + "%" : "n/a")],
    ["Mid-cruise", x => (x.pn ? x.pavg.toFixed(1) : "n/a")], ["Recommend", x => (x.rn ? signed(Math.round((x.promoters - x.detractors) / x.rn * 100)) : "n/a")], ["Low", x => String(x.low)], ["Handled", x => String(x.handled)]], c.sid);
  closing(d, [
    "This report was made by the server from the ratings in the database at the moment it was issued. Nobody typed or changed a number by hand.",
    "A cruise counts from its start. Ratings sent before that moment are kept in the database but are not part of this report.",
    "The average rating and satisfaction are made from the star ratings: the quick feedback, and the overall rating of every survey. The mid-cruise question and the six areas of the survey are shown on their own and are not part of them.",
    "One guest who gave several low answers in the survey counts as one low rating.",
    "Satisfaction is the share of ratings with 4 or 5 stars. The recommend score comes from one question, how likely guests are to recommend us from 0 to 10: the share who answer 9 or 10, minus the share who answer 0 to 6. It runs from -100 to +100.",
    "This report names no guest. A guest may send the survey with a name; the team sees it in the workspace. Comments are printed as guests wrote them. Characters the typefaces of this report do not have, such as emoji, are left out. The full text is in the spreadsheet download."]);
  finish(d, "Guest feedback");
  return save(d, `Guest feedback report ${meta.number}`);
}

/* ---------- Guest insights: what guests opened and tapped during the cruise ---------- */
export async function insightsReport(meta, c, ins, all) {
  const d = await open(meta), t = ins.totals, g = c.guests;
  head(d, "Guest insights report", t.opens ? "Guests opened the app" : "No guest activity on", t.opens ? `${t.opens} ${t.opens === 1 ? "time" : "times"}` : "this cruise", c);
  const hr = Array.from({ length: 24 }, (_, h) => (ins.hours.find(x => x.h === h) || { n: 0 }).n), peak = hr.indexOf(Math.max(...hr)), hl = h => ((h % 12) || 12) + (h < 12 ? " AM" : " PM");
  d.gap(14); d.para(t.total ? `${t.devices} ${t.devices === 1 ? "device" : "devices"}${g ? " for " + g + " guests on board" : ""}. ${t.installed} put the app on the home screen.${Math.max(...hr) ? " The busiest hour is " + hl(peak) + "." : ""}${ins.events[0] ? " The most opened event is " + ins.events[0].name + "." : ""}`
    : "No guest opened the app between the start of this cruise and the moment this report was issued.", { font: "p400i", size: 12.5, lh: 18, color: NAVY });
  facts(d, [["Devices", String(t.devices), g ? (t.devices / g).toFixed(1) + " per guest" : ""], ["Opens", String(t.opens), ""], ["Opens per device", t.devices ? (t.opens / t.devices).toFixed(1) : "n/a", ""],
    ["On home screen", String(t.installed), t.devices ? Math.round(t.installed / t.devices * 100) + "% of devices" : ""], ["Health companion", String(t.yhc), t.yhcDevices + (t.yhcDevices === 1 ? " device" : " devices")]]);
  if (t.total) {
    const SEC = { program: "Program", route: "Itinerary", feedback: "Feedback", health: "Health" }, tabs = Object.fromEntries(ins.tabs.map(x => [x.name, x]));
    const sec = Object.keys(SEC).map(k => ({ k, n: (tabs[k] ? tabs[k].n : 0) + (k === "program" ? t.opens : 0), dv: tabs[k] ? tabs[k].devices : k === "program" ? t.devices : 0 })).sort((a, b) => b.n - a.n), top = a => Math.max(1, ...a);
    const dev = k => k + (k === 1 ? " device" : " devices");
    d.h2("What guests", "look at"); sec.forEach(x => d.bar(SEC[x.k], x.n, top(sec.map(y => y.n)), String(x.n), dev(x.dv)));
    if (ins.cities.length) { d.h2("Most opened", "city pages"); ins.cities.slice(0, 10).forEach(x => d.bar(x.name, x.n, ins.cities[0].n, String(x.n), dev(x.devices))); }
    if (ins.maps.length) { d.h2("Opened in", "Google Maps"); ins.maps.slice(0, 10).forEach(x => d.bar(x.name + (x.port ? ", " + x.port : ""), x.n, ins.maps[0].n, String(x.n), dev(x.devices))); }
    if (ins.events.length) { d.h2("Most opened", "events"); ins.events.slice(0, 10).forEach(x => d.bar(x.name, x.n, ins.events[0].n, String(x.n), dev(x.devices))); }
    if (ins.days.length) { d.h2("Day by", "day"); ins.days.forEach(x => d.bar(new Date(x.d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }), x.opens, top(ins.days.map(y => y.opens)), String(x.opens), dev(x.devices))); }
    // the hours of the day as a small histogram
    d.h2("When they", "look"); d.need(96); const bw = CW / 24, base = d.y - 78, mxh = Math.max(1, ...hr);
    hr.forEach((v, h) => d.page.drawRectangle({ x: M + h * bw + 1, y: base, width: bw - 2, height: Math.max(1, v / mxh * 66), color: h === peak && v ? NAVY : rgb(158 / 255, 169 / 255, 188 / 255) }));
    d.rule(base); [0, 6, 12, 18, 23].forEach(h => d.put(hl(h), M + h * bw, base - 11, "m400", 7, GREY)); d.y = base - 20;
    const inst = ins.install || {}, got = Math.max(inst.accepted || 0, inst.installed || 0, t.installed || 0), fun = [["Saw the pop-up", inst.shown || 0], ["Tapped Add to my phone", inst.tap || 0], ["Opened it from the home screen", got], ["Chose Not now", inst.later || 0]];
    d.h2("Install", "pop-up"); fun.forEach(([l, v]) => d.bar(l, v, top(fun.map(f => f[1])), String(v), "devices"));
    const fb = ins.feedback || { opened: 0, sent: 0 }; d.h2("Feedback", "path"); d.bar("Saw a feedback page or question", fb.opened, top([fb.opened, fb.sent]), String(fb.opened), "devices"); d.bar("Sent a rating, an answer or the survey", fb.sent, top([fb.opened, fb.sent]), String(fb.sent), "devices");
    const fm = ins.forms || {}; d.h2("Phones and", "laptops"); d.bar("Phone", fm.phone || 0, top([fm.phone || 0, fm.laptop || 0]), String(fm.phone || 0), "devices"); d.bar("Laptop", fm.laptop || 0, top([fm.phone || 0, fm.laptop || 0]), String(fm.laptop || 0), "devices");
    d.bar("Switched to larger text", t.larger || 0, Math.max(1, t.devices), String(t.larger || 0), "devices");
  }
  compare(d, all.filter(x => x.devices || x.opens || x.sid === c.sid), [["Devices", x => String(x.devices || 0)], ["Per guest", x => (x.guests ? ((x.devices || 0) / x.guests).toFixed(1) : "n/a")], ["Opens", x => String(x.opens || 0)], ["Home screen", x => String(x.installed || 0)]], c.sid);
  closing(d, [
    "This report was made by the server from the usage counts in the database at the moment it was issued. Nobody typed or changed a number by hand.",
    "A cruise counts from its start. What was opened before that moment is kept in the database but is not part of this report.",
    "The app counts what is opened and tapped. It records no name, no stateroom and no location. Each phone or laptop makes up a random number once, so it is counted once. Devices where the team has signed in are left out, and so are browsers that ask not to be tracked."]);
  finish(d, "Guest insights");
  return save(d, `Guest insights report ${meta.number}`);
}
