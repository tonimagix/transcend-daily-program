/* Reads the guest list (manifest or rooming list) of a cruise from a table, in the browser. Loaded by the team workspace only
   when a file is chosen. Only names and stateroom numbers are taken; everything else in the file (passports, birthdays, phone
   numbers) is neither kept nor sent anywhere. Two layouts are known:
     one line per guest or per stateroom   Stateroom | First Name | Last Name | First Name | Last Name ...
     the rooming plan                      Guest 1 | Guest 2 | Bed | Room     on the left and on the right side of the ship
   Nothing is corrected. What looks odd goes on a list for the team. */
(function(){
"use strict";
const T = v => String(v ?? "").replace(/[ \s]+/g, " ").trim(), H = v => T(v).toLowerCase().replace(/[▼►◄*:]/g, "").trim();
const ROOM = /^(?:cabin|state ?room|room|suite)s?(?: ?(?:#|no\.?|nr\.?|number))?$/, BAD = /emergency|contact|legal|agent|company|charterer|email|phone|bed|type/;
const FIRST = /^(?:guest ?\d? )?(?:first|given|fore) ?names?(?: ?\d)?$/, LAST = /^(?:guest ?\d? )?(?:last|family|sur) ?names?(?: ?\d)?$/, ALT = /^(?:preferred|nick|badge) ?name$/, FULL = /^(?:(?:guest|passenger|pax|full|traveler)s?'? ?)?names?(?: of guest)?(?: ?\d)?$|^(?:guest|passenger|pax) ?\d{0,2}$/;
const EMPTY = /^(?:-+|tba|tbd|n\/?a|none|vacant|empty|blocked|open|crew|click.*|x+)$/i;
function head(row){
  const c = row.map(H), rooms = [], groups = [];
  c.forEach((h, j) => { if (!h) return; if (ROOM.test(h)) rooms.push(j); });
  for (let j = 0; j < c.length; j++){ const h = c[j]; if (!h || BAD.test(h)) continue;
    const pair = [j + 1, j + 2].find(k => c[k] && !BAD.test(c[k]) && ((FIRST.test(h) && LAST.test(c[k])) || (LAST.test(h) && FIRST.test(c[k]))));
    if (pair !== undefined){ groups.push(FIRST.test(h) ? {first:j, last:pair} : {first:pair, last:j}); j = pair; continue; }
    if (ALT.test(h) && groups.length){ groups[groups.length - 1].alt = j; continue; }
    if (FULL.test(h)) groups.push({full:j, more:!c[j + 1] ? j + 1 : -1}); }      /* "Guest 1" with an empty heading beside it: first name here, last name there */
  if (!rooms.length || !groups.length) return null;
  for (const g of groups){ const at = g.full ?? Math.min(g.first, g.last); g.room = rooms.reduce((a, b) => Math.abs(b - at) < Math.abs(a - at) ? b : a); }
  return groups;
}
function sheet(rows){
  let best = {list:[], look:[]};
  for (let i = 0; i < Math.min(rows.length, 25); i++){ const g = head(rows[i]); if (!g) continue; const list = [], look = [], last = {};
    for (const row of rows.slice(i + 1)) { if (row.map(H).some(h => ROOM.test(h)) && head(row)) continue;
      for (const x of g){ let room = (/\d{2,4}(?:\s*[-+&\/]\s*\d{2,4})*s?/i.exec(T(row[x.room])) || [""])[0].replace(/\s+/g, ""); const val = j => { const v = j === undefined || j < 0 ? "" : T(row[j]); return EMPTY.test(v) ? "" : v; };
        const name = (x.full !== undefined ? [val(x.full), val(x.more)] : [val(x.first), val(x.last)]).filter(Boolean).join(" ").trim(), alt = val(x.alt); if (room) last[x.room] = room;
        if (!name || /\d{2,}|@/.test(name) || !/[a-zà-žß-ÿ]{2}/i.test(name)) continue;
        if (!room && g.every(y => y.room === x.room) && g.length === 1 && last[x.room]){ room = last[x.room]; look.push(`${name}: no stateroom on this line. Taken from the line above: ${room}.`); }
        list.push({name, room, ...(alt ? {alt} : {})}); } }
    if (list.filter(y => y.room).length > best.list.filter(y => y.room).length) best = {list, look}; }
  return best;
}
/* What goes to the AI when a table cannot be read here, or for a PDF: email addresses and long numbers are taken out first. */
const hush = t => String(t).replace(/\S+@\S+/g, "").replace(/[A-Z]{0,2}\d[\d \-\/().]{6,}\d/g, "").replace(/\b[A-Z]{0,2}\d{5,}\b/g, "");
window.TCGL = {
  sheets(named){ let best = {list:[], look:[], tab:""}; for (const [tab, rows] of named){ const r = sheet(rows); if (r.list.filter(x => x.room).length > best.list.filter(x => x.room).length) best = {...r, tab}; } return best; },
  hush };
})();
