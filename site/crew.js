/* The team workspace, for every ship. Loaded only after team sign in.
   The program page is the guest page itself, opened for editing: text is changed where it stands.
   The team edits a draft. Guests see nothing until "Publish to guests".
   The assistant reads files and plain requests and works on the same draft, step by step (server/assist.mjs has its rules). */
(function(){
"use strict";
const TC = window.TC, {esc, fmt, mins, clone, CATS, VENUES, TOPICS, AREAS, WHOLE, IMGS} = TC;
const root = document.getElementById("crew");
const DKEY = "tc-crew-draft-v3";
const $ = s => root.querySelector(s);
const uid = () => "u" + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const normTime = v => { const m = TIME.exec(String(v ?? "").trim()); return m ? m[1].padStart(2,"0") + ":" + m[2] : ""; };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max || 300);
const cap = s => s ? ({wurzburg:"Würzburg", nurnberg:"Nürnberg"})[s] || s[0].toUpperCase() + s.slice(1) : s;
const CHEV = '<svg class="chev" viewBox="0 0 9 16" aria-hidden="true"><path d="M1 1l7 7-7 7"/></svg>';

/* Three access levels. In this prototype the PIN picks the level; the live version reads it from the person's login. */
const ROLES = {
  ship:       {label:"Ship team",  sections:["program","guests","feedback","fraud","share"],           edit:true},
  management: {label:"Management", sections:["program","guests","feedback","fraud","settings","team","share"], edit:true},
  executive:  {label:"Executive",  sections:["feedback","insights","fraud"],          edit:false},
  admin:      {label:"Admin",      sections:["program","guests","feedback","insights","fraud","settings","team","share"], edit:true}
};
/* The ship team calls its ratings page Feedback. Everyone else calls the same page KPI. */
const FB = role => (role || TC.role) === "ship" ? "Feedback" : "KPI";
const TABS = {program:"Program", guests:"Guests", get feedback(){ return FB(); }, settings:"Cruises", team:"Team", share:"Share", insights:"Insights", fraud:"FraudProt"};
const me = () => { if (!ROLES[TC.role]){ try { if (!sessionStorage.getItem("tc-role-reload")){ sessionStorage.setItem("tc-role-reload", "1"); location.reload(); } } catch(e){} return ROLES.executive; } return ROLES[TC.role]; };

let draft = null, section = "program", dsel = 0, mounted = false, aiOpen = false;
let history = [], msgs = [], chat = [], files = [], busy = null, fbDay = "all", saveT = null, toastT = null, waitT = null, before = null;

/* Guests see one cruise at a time. The team can work on any of them, and read the numbers of any of them.
   S.cur is the cruise that is open here, S.live the one guests see now (empty when no cruise is running: guests then see the welcome page), S.near the cruise that is nearest in time. S.base is the published program of the open
   cruise: what the draft is compared with. A cruise that is only a draft so far has none. */
const P = () => (LIVE() ? S.base || draft || TC.program : TC.program);
const SID = () => (LIVE() ? S.cur : TC.sidOf(TC.program));
const none = () => LIVE() && !S.cur;                         /* a ship without a cruise: there is nothing to edit yet */
const fresh = () => LIVE() && !S.base && !!S.cur;                       /* a new cruise nobody has published yet */
const dirty = () => (none() ? false : fresh() ? !!draft : canon(draft) !== canon(P()));
/* The day of the open cruise that is today by the ship's calendar, or -1. */
const dayNow = p => { const sh = TC.ship(), i = Math.round((new Date(sh.y, sh.mo-1, sh.d) - TC.dateFor(p, 0)) / 864e5); return p.start && i >= 0 && i < p.days.length ? i : (p.start ? -1 : TC.today()); };
const saveDraft = () => { if (none()) return; clearTimeout(saveT); saveT = setTimeout(() => { saveT = null; if (LIVE()) pushDraft(); else try { localStorage.setItem(DKEY, JSON.stringify({base:+P().rev || 0, draft})); } catch(e){} }, LIVE() ? 1200 : 400); };
const dateStr = (i, o) => TC.dateFor(draft, i).toLocaleDateString("en-US", o);
function toast(t){ const el = $("#cwToast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3800); }

/* ---------- shell ---------- */
function mount(){
  root.innerHTML = `<div class="cw" id="cw">
    <div class="cw-head">
      <div class="cw-strip" role="region" aria-label="Workspace status"><span><b id="cwRole"></b><i class="tw" id="cwShip">&nbsp;&nbsp;Team workspace</i></span><span class="dim" id="cwNote"></span><span class="cw-acct"><button data-c="bell" id="cwBell"></button><button data-c="acct" id="cwAcct"></button><button data-c="exit"><i class="vg">View </i>guest app</button></span></div>
      <header class="cw-bar"><img src="img/logo.png" alt="Transcend"><nav class="cw-tabs" id="cwNav" aria-label="Workspace"></nav>
        <div class="cw-pub"><div class="st" id="cwStatus"></div><button class="cw-link" data-c="discard" id="cwDiscard">Discard</button><button class="cw-btn" data-c="publish" id="cwPublish">Publish<i> to guests</i></button></div></header>
    </div>
    <div class="cw-cruise" id="cwCruise" role="region" aria-label="The cruise that is open"></div>
    <main class="cw-main" id="cwMain"></main>
    <div class="ai" id="cwAi">
      <div class="ai-panel" id="aiPanel" hidden><div class="ai-top"><span class="caps">Assistant</span><span><button class="cw-link" data-c="aiclear">New conversation</button><button class="cw-link" data-c="aihide">Hide</button></span></div><div class="ai-log" id="aiLog"></div></div>
      <div class="ai-bar"><div class="ai-files" id="aiFiles"></div><textarea id="aiText" rows="1" aria-label="Message to the assistant"></textarea>
        <button class="cw-link" data-c="attach" id="aiAttach">Attach</button><input type="file" id="aiFile" multiple hidden accept=".xlsx,.xls,.xlsm,.csv,.tsv,.docx,.pdf,.txt,.md,image/jpeg,image/png,image/webp,image/gif">
        <button class="cw-btn" data-c="send" id="aiSend">Send</button></div>
    </div>
    <datalist id="venues">${[...new Set([...P().days.flatMap(d => d.events.map(e => e.venue)), ...VENUES].filter(Boolean))].map(v => `<option value="${esc(v)}">`).join("")}</datalist>
    <div class="cw-drop" id="cwDrop" hidden>Drop your program to build it</div>
    <div class="cw-toast" id="cwToast" hidden role="status"></div></div>`;

  root.addEventListener("click", onClick);
  root.addEventListener("input", onInput);
  root.addEventListener("error", e => { const s = e.target && e.target.closest && e.target.closest(".shot"); if (s) s.hidden = true; }, true);     /* a photo that does not load is not offered */
  root.addEventListener("change", onChange);
  let rz = null; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (draft && document.body.classList.contains("crewmode")) renderHead(); }, 150); });      /* the line in the strip is chosen to fit the width */
  root.addEventListener("focusin", e => { const el = e.target; if (el.isContentEditable) before = el.textContent; if (el.id === "aiText" && !aiOpen){ aiOpen = true; renderLog(); } });
  root.addEventListener("focusout", onFocusOut);
  root.addEventListener("keydown", e => {
    if (e.target.isContentEditable && e.key === "Enter"){ e.preventDefault(); e.target.blur(); }
    else if (e.target.id === "aiText" && e.key === "Enter" && !e.shiftKey){ e.preventDefault(); send($("#aiText").value); }
    else if (e.key === "Escape" && aiOpen && !busy){ aiOpen = false; renderLog(); if (e.target.id === "aiText") e.target.blur(); }
  });
  root.addEventListener("paste", e => {
    const f = [...(e.clipboardData?.files || [])];
    if (f.length && me().edit){ e.preventDefault(); addFiles(f); return; }
    if (e.target.isContentEditable){ e.preventDefault(); const t = (e.clipboardData?.getData("text/plain") || "").replace(/\s+/g, " "); document.execCommand("insertText", false, t); }
  });
  $("#aiFile").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
  const drop = $("#cwDrop"), hasFiles = e => (!LIVE() || S.ai) && e.dataTransfer && [...e.dataTransfer.types].includes("Files");   // files feed the assistant
  root.addEventListener("dragover", e => { if (!hasFiles(e) || !me().edit) return; e.preventDefault(); drop.textContent = LIVE() ? "Drop the file for the assistant" : "Drop your program to build it"; drop.hidden = false; });
  root.addEventListener("dragleave", e => { if (!e.relatedTarget) drop.hidden = true; });
  root.addEventListener("drop", e => { if (!hasFiles(e) || !me().edit) return; e.preventDefault(); drop.hidden = true; addFiles(e.dataTransfer.files); });
  TC.on(what => { if (!document.body.classList.contains("crewmode") || !draft) return; renderHead(); if (what === "feedback" && section === "feedback") renderMain(); });
}

function renderHead(){
  const r = me(), ed = r.edit, d = ed && dirty();
  if (!r.sections.includes(section)) section = r.sections[0];
  TC.morph($("#cwRole"), esc(r.label) + "<i> access</i>");
  TC.morph($("#cwShip"), "&nbsp;&nbsp;" + esc(LIVE() && S.ship ? shipOf(S.ship) : "Team workspace"));
  const one = v => String(v || "").trim().split(/\s+/)[0], dby = one(S.draftBy), pby = one(S.by);
  const away = LIVE() && !!S.cur && S.cur !== S.live, cs = (cruiseOf(S.cur) || {}).state || "";    /* the open cruise is not the one guests see now */
  const lines = none() ? ["No cruise on this ship yet."] : !ed ? ["View only."] : !LIVE() ? ["You are editing a draft. Guests see nothing until you publish." + (TC.store.db ? "" : " Preview: saved on this device only."), "Draft. Guests see nothing until you publish."]
    : d ? [`Draft${dby ? ", last change by " + dby + " " + dayClock(S.draftAt) : ""}. Guests do not see it yet.`, `Draft${dby ? " by " + dby : ""}. Guests do not see it yet.`, "Draft. Guests do not see it yet."]
    : away && S.at ? (cs === "ended" ? ["This cruise is over. Guests no longer see it.", "This cruise is over."]
        : cs === "coming" ? [`${pby ? pby + " published " : "Published "}${dayClock(S.at)}. Guests see it ${seenFrom(cruiseOf(S.cur))}.`, "Published. Guests do not see it yet.", "Published."]
        : [`${pby ? pby + " published " : "Published "}${dayClock(S.at)}. Guests see a cruise that started later.`, "Published. Guests see another cruise now.", "Published."])
    : S.at ? [`Guests see the version ${pby ? pby + " published " : "published "}${dayClock(S.at)}.`, `${pby ? pby + " published " : "Published "}${dayClock(S.at)}.`, "Published."]
    : away ? (cs === "coming" && !fresh() ? [`Guests see this cruise ${seenFrom(cruiseOf(S.cur))}. Nothing published from here yet.`, "Guests do not see this cruise yet.", "Not started yet."] : cs === "ended" && !fresh() ? ["This cruise is over. Guests no longer see it.", "This cruise is over."] : ["Nothing published for this cruise yet.", "Nothing published yet."])
    : ["Guests see the built-in program. Nothing published from here yet.", "Nothing published from here yet."];
  const note = $("#cwNote"); note.title = lines[0]; for (const l of lines){ note.textContent = l; if (note.scrollWidth <= note.clientWidth + 1) break; }
  const al = alerts().length; TC.morph($("#cwBell"), `Alerts${al ? `<b>${al}</b>` : ""}`); $("#cwBell").classList.toggle("on", al > 0);
  const nm = who().trim().split(/\s+/); TC.morph($("#cwAcct"), nm[0] ? esc(nm[0]) + (nm.length > 1 ? "<i> " + esc(nm.slice(1).join(" ")) + "</i>" : "") : "Account"); root.classList.toggle("live", LIVE()); root.classList.toggle("aion", LIVE() && !!S.ai && !none()); root.classList.toggle("nocruise", none()); root.classList.toggle("view", !ed); root.classList.toggle("dirty", !!d); root.classList.toggle("many", r.sections.length > 5);
  const st = $("#cwStatus"); st.className = "st" + (d ? " dirty" : "");
  TC.morph(st, ed ? `<i></i><span>${d ? "Changes not published" : "All published"}</span>` : "");
  $("#cwDiscard").hidden = $("#cwPublish").hidden = $("#aiAttach").hidden = !ed;
  $("#cwDiscard").disabled = !d; $("#cwPublish").disabled = !d;
  $("#aiText").placeholder = ed ? (LIVE() ? innerWidth < 560 ? "Ask anything" : "Ask for any change, on any day, or attach a file" : "Ask the assistant, or drop a file to build the program") : "Ask about guest feedback";
  const nav = $("#cwNav"), n = TC.feedback.length; const tabsOf = r.sections.filter(k => k !== "fraud"); nav.style.setProperty("--n", tabsOf.length); nav.style.setProperty("--i", tabsOf.indexOf(section === "fraud" ? "feedback" : section));      /* FraudProt has no tab of its own: it is opened from the KPI page and shows as part of it */
  { const cb = $("#cwCruise"); TC.morph(cb, cruiseBar()); cb.hidden = !LIVE() || (!S.cur && S.ships.length < 2); }
  TC.morph(nav, tabsOf.map(k => `<button data-c="nav" data-s="${k}" ${k===section || (k==="feedback" && section==="fraud")?'aria-current="page"':""}>${TABS[k]}${k==="feedback" && (LIVE() ? S.open : n) ? " (" + (LIVE() ? S.open : n) + ")" : ""}</button>`).join("") + `<i class="ind"></i>`);
}
/* A cruise nobody has published yet reads in the lists the way its draft reads right now. A published cruise keeps what guests see. */
function mirror(){
  const c = cruiseOf(S.cur); if (!c || c.kind !== "draft" || !draft) return;
  Object.assign(c, {title:draft.title || "", name:draft.name || "", start:draft.start || null, from:draft.from || "", until:draft.until || "", early:draft.early === true, guests:draft.guests ?? null, ports:(draft.days || []).map(d => d.port || ""), ...spanOf(draft)});
}
/* Under the tabs: which cruise is open, and whether guests see it now. With more than one cruise it is a list to choose from. */
function cruiseBar(){
  if (!LIVE()) return "";
  /* Someone who works on several ships chooses the ship first. Everything below it belongs to that ship. */
  const ships = S.ships.length > 1 ? `<span class="caps">Ship</span><select class="in shipsel" data-c2="ship" aria-label="Which ship is open">${S.ships.map(x => `<option value="${esc(x.id)}" ${x.id === S.ship ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : "";
  if (!S.cur) return ships;
  mirror();
  const c = cruiseOf(S.cur) || {sid:S.cur, title:draft ? draft.title : "", name:draft ? draft.name : "", kind:"draft", state:"coming", a:"", b:"9999"}, admin = me().sections.includes("settings");
  const opt = x => `<option value="${esc(x.sid)}" ${x.sid === S.cur ? "selected" : ""}>${esc(cruiseLabel(x))}, ${esc(rangeText(x))}${x.kind === "draft" ? ", not published yet" : x.sid === S.live ? ", guests see it now" : ""}</option>`;
  const state = c.kind === "draft" ? "New cruise, not published yet" : S.cur === S.live ? (c.state === "coming" ? `Open for guests now. The cruise starts ${startOfCruise(c)}` : "Guests see this cruise now")
    : c.state === "coming" ? (c.early === true ? "Coming. Opens for guests before its start" : `Coming. Guests see it from ${startOfCruise(c)}`) : c.state === "ended" ? "Over. Guests no longer see it" : "Running. Guests see a cruise that started later";
  return `${ships}<span class="caps">Cruise</span>${S.cruises.length > 1 ? `<select class="in" data-c2="cruise" aria-label="Which cruise is open">${S.cruises.map(opt).join("")}</select>` : `<b title="${esc(cruiseLabel(c))}">${esc(cruiseLabel(c))}</b><span class="rg" title="${esc(rangeText(c))}">${esc(c.a ? dayText(c.a).replace(/, \d{4}$/, "") + " to " + dayText(c.b) : rangeText(c))}</span>`}
    <span class="cs ${S.cur === S.live ? "on" : ""}"><i></i>${esc(state)}</span>${admin && section !== "settings" ? `<button class="cw-link" data-c="nav" data-s="settings">All cruises</button>` : ""}`;
}
/* The page under the tabs. Staying on a section, a redraw touches only what changed: nothing blinks, the cursor
   stays put. Moving to another section, the old page dissolves into the new one, and the new one opens at its top. */
let shownSec = null, mainJob = null;
const shipOf = id => (S.ships.find(x => x.id === id) || {name:"Transcend Connect"}).name;
const noneHTML = () => `<div class="pg"><h1>No cruise on <em>${esc(shipOf(S.ship))}</em> yet</h1><p class="rp-lede">${canGuests() ? "Add the first cruise of this ship. It starts as a draft, and guests see nothing until you publish." : "As soon as the office adds a cruise for this ship, you find it here."}</p>${canGuests() ? `<div class="acts"><button class="cw-btn" data-c="addcruise">Add a cruise</button></div>` : ""}</div>`;
const mainHTML = () => none() && !["settings", "team", "share"].includes(section) && !(section === "feedback" && isFleet()) ? noneHTML() : section === "program" ? programHTML() : section === "feedback" ? kpiHTML() : section === "team" ? teamHTML() : section === "share" ? shareHTML() : section === "insights" ? insightsHTML() : section === "guests" ? guestsHTML() : section === "fraud" ? fraudHTML() : settingsHTML();
function renderMain(focus, top){
  if (dsel >= draft.days.length) dsel = draft.days.length - 1;
  const main = $("#cwMain"), after = () => { if (top) scrollTo(0,0); if (focus){ const el = root.querySelector(focus); if (el) el.focus(); } };
  const draw = fresh => { const html = mainHTML(); if (fresh) TC.hard(main, html); else TC.morph(main, html); if (section === "share") drawQr(); };
  if (mainJob){ mainJob.push(after); return; }                       /* a dissolve is on its way and will draw the newest state */
  if (shownSec === section){ draw(false); after(); return; }
  if (shownSec === null || !document.body.classList.contains("crewmode")){ shownSec = section; draw(true); after(); return; }
  mainJob = [after];
  TC.swap(() => { const job = mainJob; mainJob = null; shownSec = section; draw(true); for (const f of job) f(); }, main);
}
function renderAll(){ renderHead(); renderMain(); renderLog(); renderFiles(); }
function changed(rerender, focus, top){ saveDraft(); renderHead(); if (rerender) renderMain(focus, top); }

/* ---------- program: the guest page, live for editing ---------- */
function evRow(e){
  return `<li><div class="er" data-id="${esc(e.id)}">
    <div class="tm"><input class="in" type="time" data-f="t" value="${esc(e.t)}" aria-label="Starts" required><label>to <input class="in" type="time" data-f="e" value="${esc(e.e||"")}" aria-label="Ends"></label></div>
    <div class="what"><h3 contenteditable="true" spellcheck="true" data-f="title" data-ph="Event title">${esc(e.title)}</h3>
      <input class="in ven" data-f="venue" value="${esc(e.venue)}" list="venues" placeholder="Venue" aria-label="Venue">
      <p class="nt" contenteditable="true" spellcheck="true" data-f="note" data-ph="Add a note for guests">${esc(e.note||"")}</p>
      <div class="side"><select class="in" data-f="cat" aria-label="Type">${Object.entries(CATS).map(([k,l]) => `<option value="${k}" ${k===e.cat?"selected":""}>${l}</option>`).join("")}</select><button class="cw-link red" data-c="delev">Remove</button></div></div></div></li>`;
}
function programHTML(){
  const d = draft.days[dsel], N = draft.days.length, key = TC.imgOf(d), auto = TC.imgOf({port:d.port});
  const cur = IMGS.includes(d.img) || d.img === "none" ? d.img : "";
  const evs = [...d.events].sort((a,b) => (normTime(a.t)||"") < (normTime(b.t)||"") ? -1 : 1);
  const groups = [["Needs a", "start time", e => !normTime(e.t)], ["The","morning", e => normTime(e.t) && mins(e.t) < 720], ["The","afternoon", e => normTime(e.t) && mins(e.t) >= 720 && mins(e.t) < 1080], ["The","evening", e => normTime(e.t) && mins(e.t) >= 1080]];
  const sched = groups.map(([a,b,f]) => { const rows = evs.filter(f); return rows.length ? `<h2 class="h2">${a} <em>${b}</em></h2><ol class="cw-rows">${rows.map(evRow).join("")}</ol>` : ""; }).join("");
  /* what guests see at this moment, when the day being edited is today */
  let live = ""; const pub = S.cur === S.live || !LIVE() ? P().days[dsel] : null;
  if (pub && dsel === dayNow(P())){ const now = TC.ship(), m = now.h*60 + now.mi, all = [...pub.events].filter(e => normTime(e.t)).sort((a,b) => mins(a.t) - mins(b.t)), end = e => { if (!e.e) return mins(e.t) + 45; const en = mins(e.e); return en <= mins(e.t) ? en + 1440 : en; };
    const on = all.filter(e => mins(e.t) <= m && end(e) > m), nx = all.find(e => mins(e.t) > m);
    if (on.length) live = `<section class="nowband"><span class="caps"><i></i>Guests see now</span>${on.map(e => `<div class="now"><span><h2>${esc(e.title)}</h2><span class="caps">${esc(e.venue)}</span></span><div class="ends solo"><span>Started ${fmt(e.t)}</span><span>Ends <b>${fmt(e.e) || "soon"}</b></span></div></div>`).join("")}</section>`;
    else if (nx) live = `<section class="nowband next"><span class="caps"><i></i>Up next for guests</span><div class="now"><span><h2>${esc(nx.title)}</h2><span class="caps">${esc(nx.venue)}</span></span><div class="ends solo"><span>Starts ${fmt(nx.t)}</span><span>In <b>${TC.dur(mins(nx.t) - m)}</b></span></div></div></section>`; }
  return `<div class="cw-days"><nav class="days" role="tablist" aria-label="Days"><div class="track" style="--n:${N};--i:${dsel}">${draft.days.map((x,i) => `<button class="day" role="tab" aria-selected="${i===dsel}" data-c="dsel" data-i="${i}"><span class="caps">${dateStr(i,{weekday:"short"})}</span><span class="n">${TC.dateFor(draft,i).getDate()}</span><span class="p">${esc(x.port) || "No port yet"}</span></button>`).join("")}<i class="ind"></i></div></nav>
      <button class="cw-addday" data-c="addday"><span class="caps">Add a day</span><b>+</b></button></div>
    <p class="cw-key"><i></i><span>Click a shaded box to change it. Guests see nothing until you press Publish.</span></p>
    <div class="dayGrid cw-grid">
      <div class="g-t"><div class="title pad"><span class="caps">Day ${dsel+1} of ${N}, ${dateStr(dsel,{weekday:"long",month:"long",day:"numeric"})}</span>
        <h1><span class="lead">${dateStr(dsel,{weekday:"long"})} in</span> <em contenteditable="true" spellcheck="false" data-df="port" data-ph="Port name">${esc(d.port)}</em></h1></div></div>
      <div class="photo ${key?"":"none"}"><div class="stack">${key?`<img src="${esc(TC.srcOf(key))}" alt="" referrerpolicy="no-referrer">`:""}</div><div class="cap caps"><span>${esc(d.port)}${d.country?", "+esc(d.country):""}</span><span>Day ${dsel+1} of ${N}</span></div></div>
      <div class="g-g">
        <dl class="facts">${[["Arrive","arrive"],["All aboard","aboard"],["Depart","depart"]].map(([l,k]) => `<div><dt class="caps">${l}</dt><dd><input class="in" type="time" data-df="${k}" value="${esc(d[k])}" aria-label="${l}"></dd></div>`).join("")}</dl>
        <div class="note pad"><p contenteditable="true" spellcheck="true" data-df="note" data-ph="Write a short note for this day">${esc(d.note)}</p><span class="caps" contenteditable="true" spellcheck="false" data-df="by" data-ph="Signed by (optional)">${esc(d.by||"")}</span></div>
        <dl class="cw-kv"><div><dt class="caps">Country</dt><dd contenteditable="true" spellcheck="false" data-df="country" data-ph="Country">${esc(d.country)}</dd></div>
          <div><dt class="caps">Photo</dt><dd><select class="in" data-df="img" aria-label="Photo"><option value="">Automatic${auto ? ", " + cap(auto) : TC.cityShot(d) ? ", first photo of the city page" : ", brand image"}</option>${IMGS.map(k => `<option value="${k}" ${cur===k?"selected":""}>${cap(k)}</option>`).join("")}<option value="none" ${cur==="none"?"selected":""}>Brand image</option></select></dd></div></dl>
        ${shipEdHTML(d)}
        ${cityHTML(d)}
        <button class="cw-link red cw-rmday" data-c="rmday" ${N<2?"disabled":""}>Remove this day</button>
      </div>
      <div class="g-b cw-b">${live}${sched || `<p class="cw-hint">${LIVE() ? "Nothing on this day yet. Add the first event below." : "Nothing on this day yet. Add an event, or drop your program anywhere on this page."}</p>`}
        <button class="cw-add" data-c="addev"><span>Add an event</span><b>+</b></button></div>
    </div>`;
}
/* ---------- Where the ship is. A map link, the place in the team's own words (a pier, a landmark, a street), or both. Words the map does not know go to the AI, which names the place for the map and never gives a point itself. The server finds the point on the map (server/place.mjs), the
   team checks it, and guests get Walk to the ship and Get an Uber on that day. Both fields empty: guests see nothing. ---------- */
function shipEdHTML(d){
  const has = d.shipLink || d.shipAddr, q = d.shipAt || d.shipAddr, busy = S.shipBusy === d;
  const say = !has ? "Paste a map link, or say where the ship is in your own words. Leave both empty and guests see nothing." : busy ? "Looking for it on the map." : d.shipAt ? (d.shipNear ? `Found on the map, near ${esc(d.shipNear)}. Please check the pin. Guests get Walk to the ship and Get an Uber.` : "Found on the map. Please check the pin. Guests get Walk to the ship and Get an Uber.") : d.shipAsked ? "The exact point was not found. Guests still read your words and get the map button, but no Uber. For the exact point, paste a Google Maps link." : "Press Find it, so guests also get the Uber button.";
  return `<div class="cw-ship"><span class="caps">Where the ship is</span><p class="cw-hint">${say}</p>
    <label class="caps lb" for="shipLink">Map link</label><input class="in" id="shipLink" type="url" inputmode="url" data-df="shipLink" maxlength="600" placeholder="Paste a Google Maps link" value="${esc(d.shipLink || "")}">
    <label class="caps lb" for="shipAddr">Where it is, as guests read it</label><input class="in" id="shipAddr" data-df="shipAddr" maxlength="160" placeholder="Pier, landmark or street, in your own words" value="${esc(d.shipAddr || "")}">
    <label class="caps lb" for="dockNote">Notice for guests on their way (optional)</label><input class="in" id="dockNote" data-df="dockNote" maxlength="220" placeholder="For example: We are moored behind the Viva ship. Please walk past it to reach us." value="${esc(d.dockNote || "")}">
    <label class="caps lb" for="dockUntil">Show the notice until (ship time, optional)</label><input class="in" id="dockUntil" data-df="dockUntil" type="time" value="${esc(d.dockUntil || "")}">
    <p class="cw-hint">The location shows on today's page only, and only while the ship is moored: from arrival to departure.</p>
    <div class="acts"><button class="cw-btn" data-c="shipfind" ${busy || !has ? "disabled" : ""}>${busy ? "One moment" : "Find it"}</button>${has && !busy ? (q || d.shipLink ? `<a class="cw-link" href="${esc(q ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q) : d.shipLink)}" target="_blank" rel="noopener">Check it on the map</a>` : "") + `<button class="cw-link red" data-c="shiprm">Remove</button>` : ""}</div></div>`;
}
async function shipFind(){
  const d = draft.days[dsel], link = str(d.shipLink, 600), addr = str(d.shipAddr, 160); if (S.shipBusy || !(link || addr)) return;
  if (link && !/^https:\/\//.test(link)){ toast("A map link starts with https. Copy it with Share in Google Maps."); return; }
  if (!LIVE()){ toast("This works on the live site."); return; }
  S.shipBusy = d; renderMain();
  try { const r = await TC.api("POST", "place", {shipLink:link, shipAddr:addr, port:str(d.port, 60)}); if (d.shipLink !== link && (d.shipLink || "") !== link || (d.shipAddr || "") !== addr) return;      /* changed while waiting */
    if (r.at) d.shipAt = r.at; else delete d.shipAt; if (r.near && r.at) d.shipNear = r.near; else delete d.shipNear; if (!addr && r.name) d.shipAddr = r.name; d.shipAsked = true; changed(false); toast(r.at ? "Found. Please check the pin on the map." : "The exact point was not found."); }
  catch(e){ if (e.status === 401) return signedOut(); toast(e.message); }
  finally { S.shipBusy = null; renderMain(); }
}
/* ---------- The city page of a port. One button: photos are looked up in Wikimedia Commons, the free picture library behind
   Wikipedia, and the AI writes the text and chooses the photos that show the place. The team reads it, changes what it likes,
   and publishes with the program. Guests open it from the itinerary. ---------- */
const small = src => String(src).replace(/\/\d{2,4}px-/, "/330px-");
const ownCity = d => d.city && TC.portKey(d.city.port || d.port) === TC.portKey(d.port) ? d.city : null;
function cityHTML(d){
  if (!window.TC_PORTS && !cityHTML.asked){ cityHTML.asked = true; TC.ports().then(() => { if (draft && $("#cwMain")) renderMain(); }); }     /* the built-in pages, to say whether this port has one */
  const own = ownCity(d), other = d.city && !own, built = !!(window.TC_PORTS || {})[TC.portKey(d.port)], port = esc(d.port || "this port"), busy = S.cityBusy, noAI = LIVE() && !S.ai;
  const say = busy ? busy + "." : other ? `This page was written for ${esc(d.city.port)}. Ask the AI for ${port}.` : own ? `${own.ai ? "Written with AI. " : ""}Read it before you publish. Guests open it from the itinerary.` : (built ? `Guests see the built-in page for ${port}. ${noAI ? "More photos can be added here." : "The AI can write a new one with more photos."}` : `No city page for ${port} yet.`) + (noAI ? " The AI is not switched on for this site, so only photos are found." : "");
  const found = S.cityFound && S.cityFound.key === TC.portKey(d.port) ? S.cityFound.list : [], picked = own ? own.photos || [] : [], rest = found.filter(f => !picked.some(x => x.src === f.src));
  const shot = (f, on, n) => `<button class="shot ${on ? "on" : ""}" data-c="cityshot" data-src="${esc(f.src)}" aria-pressed="${on}" aria-label="Photo ${n + 1}${f.by ? " by " + esc(f.by) : ""}" title="${esc([f.by, f.lic].filter(Boolean).join(", "))}"><img src="${esc(small(f.src))}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`;
  return `<div class="cw-city"><span class="caps">City page</span><p class="cw-hint">${say}</p>
    ${own || built ? `<p class="cw-map"><b>Maps are built in.</b> On this city page guests get an Open in Google Maps button under every place worth seeing. One tap starts walking directions on their phone.</p>` : ""}
    <div class="acts"><button class="cw-btn" data-c="cityai" ${busy ? "disabled" : ""}>${busy ? "One moment" : noAI ? "Find photos" : own ? "Ask the AI again" : "Write with AI and find photos"}</button>${d.city && !busy ? `<button class="cw-link red" data-c="cityrm">Remove</button>` : ""}</div>
    ${own ? `${picked.length || rest.length ? `<span class="caps lb">Photos guests see: ${picked.length} of 6. Click to add or take out.</span>${picked.length && TC.isUrl(TC.imgOf(d)) ? `<p class="cw-hint">The first photo is also the photo of this day. To change it, take the first one out: the next one moves up.</p>` : ""}<div class="shots">${picked.map((f, n) => shot(f, true, n)).join("")}${rest.map((f, n) => shot(f, false, picked.length + n)).join("")}</div>` : ""}
      <span class="caps lb">In one sentence</span><p class="cw-ed" contenteditable="true" spellcheck="true" data-cf="lead" data-ph="What this place is">${esc(own.lead || "")}</p>
      <label class="caps lb" for="cityKnow${S.cityRev}">Good to know, one fact per line</label><textarea class="in cw-ta" id="cityKnow${S.cityRev}" data-cf="know" rows="5">${esc((own.know || []).join("\n"))}</textarea>
      <label class="caps lb" for="citySee${S.cityRev}">Worth seeing, one per line. Name: what it is</label><textarea class="in cw-ta" id="citySee${S.cityRev}" data-cf="see" rows="5">${esc((own.see || []).map(x => x[0] + (x[1] ? ": " + x[1] : "")).join("\n"))}</textarea>
      <p class="cw-hint">Google looks for each name in ${port}, so write the name as it is found on a map.</p>` : ""}</div>`;
}
/* The photo search. Two looks into Wikimedia Commons: its "Quality images" first, then a plain search. Only landscape photos,
   large enough, under a license that allows use with the photographer's name. Maps, flags and coats of arms are left out. */
async function findPhotos(port, country){
  const look = async q => { try { const u = "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({action:"query", format:"json", formatversion:"2", origin:"*", generator:"search", gsrnamespace:"6", gsrlimit:"40", gsrsearch:q, prop:"imageinfo", iiprop:"url|size|mime|extmetadata", iiurlwidth:"1280", iiextmetadatafilter:"Artist|LicenseShortName|ImageDescription"});
      const c = new AbortController(), tm = setTimeout(() => c.abort(), 9000), j = await fetch(u, {signal:c.signal, credentials:"omit", referrerPolicy:"no-referrer"}).then(r => r.json()); clearTimeout(tm);
      return ((j.query && j.query.pages) || []).sort((a, b) => (a.index || 0) - (b.index || 0)); } catch(e){ return []; } };
  const bare = v => String(v || "").split(/[?#]/)[0];
  const plain = v => String(v || "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
  const [a, b] = await Promise.all([look(`${port} incategory:"Quality images" filetype:bitmap filew:>1400`), look(`${port} ${country || ""} (skyline OR "old town" OR cityscape OR view) filetype:bitmap filew:>1400`)]);
  const out = [], seen = new Set();
  for (const p of a.concat(b)){ const ii = p.imageinfo && p.imageinfo[0], m = (ii && ii.extmetadata) || {}; if (!ii || seen.has(p.title)) continue; seen.add(p.title);
    const lic = plain((m.LicenseShortName || {}).value), ratio = ii.width / Math.max(1, ii.height), name = plain(p.title.replace(/^File:/, "").replace(/\.[a-z]{3,4}$/i, "").replace(/_/g, " "));
    if (ii.mime !== "image/jpeg" || ii.width < 1400 || ratio < 1.25 || ratio > 2.1 || !/^(CC BY(-SA)? \d|CC0|Public domain)/i.test(lic)) continue;
    if (/\b(map|karte|plan|wappen|coat of arms|flag|flagge|logo|diagram|locator|stamp|poster|document|portrait)\b/i.test(name)) continue;
    /* Wikimedia adds a tracking tail (?utm_...) to the addresses it hands out. Guests' phones do not need to send it, and the photo loads the same without it. */
    const src = bare(ii.thumburl), page = bare(ii.descriptionurl);
    if (!/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^\/?#"'<>\\\s]{1,240}\/\d{2,4}px-[^\/?#"'<>\\\s]{1,260}$/.test(src)) continue;
    out.push({src, by:str(plain((m.Artist || {}).value), 60), lic:str(lic, 40), page:/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^?#"'<>\\\s]{1,260}$/.test(page) ? page : "", title:str(name + ". " + plain((m.ImageDescription || {}).value), 150)});
    if (out.length >= 14) break; }
  return out;
}
/* n: the day. Gives back what went wrong, or nothing. */
async function cityAI(n = dsel){
  const d = draft.days[n], port = str(d.port, 60), key = TC.portKey(port);
  if (S.cityBusy) return "Another city page is being written right now."; if (port.length < 2){ toast("Type the port name first."); return "This day has no port name yet."; }
  S.cityBusy = "Looking for photos of " + port; renderMain();
  try {
    const found = await findPhotos(port, str(d.country, 60));
    S.cityBusy = "Writing about " + port; renderMain();
    let r = null, why = "";
    if (LIVE() && S.ai){ try { r = await TC.api("POST", "city", {port, country:str(d.country, 60), titles:found.map(f => f.title)}); } catch(e){ if (e.status === 401){ S.cityBusy = ""; return signedOut(); } why = e.message; } }
    else why = LIVE() ? "The photos are in. The AI is not switched on for this site, so there is no text." : "The photos are in. The preview cannot write the text. On the live site the AI does.";
    const cur = draft.days[n]; if (!cur || TC.portKey(cur.port) !== key) return "The day changed while the page was written.";      /* the day or its port changed while waiting */
    const pick = r && r.pick && r.pick.length >= 2 ? r.pick : found.slice(0, 5).map((_, i) => i), photos = pick.map(i => found[i]).filter(Boolean).slice(0, 6).map(f => ({src:f.src, by:f.by, lic:f.lic, page:f.page}));
    if (!r && !photos.length){ toast(why || "Nothing was found for " + port + "."); return why || "Nothing was found for " + port + "."; }
    const keep = ownCity(cur);
    /* The port goes in last: the page must carry the port it was written for, whatever the answer says, so a renamed day never shows another city's page. */
    cur.city = Object.assign({}, r ? r.city : {lead:keep ? keep.lead : "", know:keep ? keep.know : [], see:keep ? keep.see : []}, {port, photos});
    S.cityFound = {key, list:found}; S.cityRev++; S.cityBusy = ""; changed(true);
    toast(r ? "Done. Read it before you publish." : (why || "The photos are in. The text could not be written this time."));
    return r ? "" : why || "The photos are in, but the text could not be written this time.";
  } finally { if (S.cityBusy){ S.cityBusy = ""; renderMain(); } }
}
function tidy(){ draft.title = str(draft.title, 80); for (const d of draft.days){ for (const k of ["port","country"]) d[k] = str(d[k], 60); d.note = str(d.note, 400); if (d.by !== undefined) d.by = str(d.by, 60); for (const e of d.events){ e.title = str(e.title, 120); e.venue = str(e.venue, 80); e.note = str(e.note, 300); } } }
function validate(){
  for (const [i,d] of draft.days.entries()){
    if (!d.port) return `Day ${i+1} has no port name yet.`;
    for (const e of d.events){ if (!normTime(e.t)) return `Day ${i+1}: "${e.title || "an event"}" has no start time.`; if (!e.title) return `Day ${i+1}: the event at ${fmt(e.t)} has no title.`; }
  }
  return "";
}

/* ---------- sailing settings and team access ---------- */
function settingsHTML(){
  const live = LIVE(), w = spanOf(draft), c = cruiseOf(S.cur), lastDay = draft.start ? dayText(w.b, {weekday:"long", month:"long", day:"numeric"}) : "";
  const stateOf = x => x.kind === "draft" ? "Draft, not published" : (STATE[x.state] || "") + (x.sid === S.live ? ", guests see it now" : x.early === true && x.state === "coming" ? ", opens before its start" : "") + (x.draft ? ", changes not published" : "");
  const list = !live ? "" : `<h1>${S.ships.length > 1 ? `Cruises on <em>${esc(shipOf(S.ship))}</em>` : `All <em>cruises</em>`}</h1><p class="rp-lede">Guests see a cruise only between its start and its end. Outside of that they see a welcome page, with no schedule. To open a coming cruise for guests before its start, use Change times. Every cruise keeps its own program, ratings and reports.</p>
    <table class="mx cruises"><thead><tr><th>Cruise</th><th>From</th><th>To</th><th>Status</th><th><span class="vh">Open</span></th></tr></thead><tbody>${S.cruises.map(x => `<tr class="${x.sid === S.cur ? "cur" : ""}">
      <th>${esc(cruiseLabel(x))}${x.name && x.title ? `<small>${esc(x.title)}</small>` : ""}${x.brand ? `<small class="bd"><i style="background:${esc(x.brand.main)}"></i><i style="background:${esc(x.brand.accent)}"></i>${esc(x.brand.name || "Client brand")}</small>` : ""}</th>
      <td data-l="From">${x.a ? esc(dayText(x.a)) + `<small>${esc(fmt(x.a.slice(11)))}</small>` : "No date yet"}</td><td data-l="To">${x.a ? esc(dayText(x.b)) + `<small>${esc(fmt(x.b.slice(11)))}</small>` : ""}</td>
      <td data-l="Status">${esc(stateOf(x))}</td>
      <td class="r">${x.kind !== "draft" && x.a ? `<button class="cw-link" data-c="times" data-sid="${esc(x.sid)}">Change times</button>` : ""}${x.sid === S.cur ? `<span class="caps">Open now</span>` : `<button class="cw-link" data-c="opencruise" data-sid="${esc(x.sid)}">Open</button>`}</td></tr>`).join("")}</tbody></table>
    ${S.live ? "" : `<p class="cw-hint">${S.opens ? `No cruise is running right now. Guests see the welcome page until ${esc(whenText(S.opens.slice(0, 10), S.opens.slice(11)))}.` : "No cruise is running or coming. Guests see the welcome page."}</p>`}
    <div class="acts"><button class="cw-btn" data-c="addcruise">Add a cruise</button></div>`;
  if (none()) return `<div class="pg"><span class="caps">Cruises</span>${list}${shipsHTML()}</div>`;
  const off = live && c && c.kind === "published" && S.cur !== S.live;
  return `<div class="pg"><span class="caps">Cruises</span>${list}
    ${live ? `<h2 class="h2">This <em>cruise</em></h2>` : `<h1>This <em>cruise</em></h1>`}<p class="${live ? "body" : "rp-lede"}">The basics guests and the KPI page rely on. They are part of the draft of this cruise, so publish when you are done.</p>
    <div class="pg-form">
      <div class="field"><label class="caps" for="sfTitle">Cruise name</label><input id="sfTitle" data-sf="title" value="${esc(draft.title||"")}"><small>Guests see this name.</small></div>
      <div class="field wide"><label class="caps" for="sfName">Internal name</label><input id="sfName" data-sf="name" maxlength="80" value="${esc(draft.name||"")}"><small>Only the team sees it: in this list, on the KPI page and on reports. For example the client or the group.</small></div>
      ${live && S.ships.length > 1 ? `<div class="field wide"><label class="caps" for="sfShip">Ship</label><select id="sfShip" data-c2="moveship" ${S.cur === S.live || (c && c.kind === "draft" && !c.draft) ? "disabled" : ""}>${S.ships.map(x => `<option value="${esc(x.id)}" ${x.id === S.ship ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select><small>${S.cur === S.live ? "Guests see this cruise now, so it stays on its ship." : "Changed at once, after one more question. Not part of the draft."}</small></div>` : ""}
      <div class="field"><label class="caps" for="sfStart">First day</label><input id="sfStart" type="date" data-sf="start" value="${esc(draft.start||"")}"><small>The date of day 1. Empty means demo mode: today is always day 3.</small></div>
      <div class="field"><label class="caps" for="sfGuests">Guests on board</label><input id="sfGuests" type="number" min="0" max="400" data-sf="guests" value="${esc(draft.guests ?? "")}"></div>
      <div class="field"><label class="caps" for="sfFrom">Starts at</label><input id="sfFrom" type="time" data-sf="from" value="${esc(draft.from||"")}"><small>Ship time on the first day. Guests see this cruise from this moment, and its numbers count from here. The standard is 12:00 PM.</small></div>
      <div class="field"><label class="caps" for="sfUntil">Ends at</label><input id="sfUntil" type="time" data-sf="until" value="${esc(draft.until||"")}"><small>Ship time on the last day${lastDay ? ", " + esc(lastDay) : ""}. After it guests no longer see this cruise. The standard is 12:00 PM.</small></div>
      <div class="field wide"><label class="caps" for="sfPulse">Mid-cruise question</label><select id="sfPulse" data-sf="pulse">${(() => { const n = draft.days.length, mid = n >= 4 ? Math.ceil(n / 2) : 0, cur = Number.isInteger(draft.pulse) ? draft.pulse : "";
          return `<option value="" ${cur === "" ? "selected" : ""}>${mid ? `The middle day, day ${mid}` : "Off, the cruise is too short"}</option>${draft.days.map((d, i) => `<option value="${i+1}" ${cur === i+1 ? "selected" : ""}>Day ${i+1}${d.port ? ", " + esc(d.port) : ""}</option>`).join("")}<option value="0" ${cur === 0 ? "selected" : ""}>Do not ask</option>`; })()}</select><small>On that day the app asks every guest once: "Are you enjoying your journey?", with five faces. A guest who does not answer is asked again on the next days, longer on a longer cruise, and never on the last day. The answers are on the ${FB()} page.</small></div></div>
    ${live ? brandHTML() : ""}
    ${live ? `<h2 class="h2">Event <em>Order</em></h2><p class="body">Choose the Excel file of the Event Order for this cruise. Its Itinerary and Day tabs are read here on your computer, and the program is built from them as a draft. Nothing reaches guests until you publish.</p>
    <div class="acts"><button class="cw-btn" data-c="eopick">Choose the Event Order</button>${eoLast && eoLast.sid === S.cur ? `<button class="cw-btn out" data-c="eolast">Show the last result</button>` : ""}<input type="file" id="eoFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div>` : ""}
    ${live ? `<h2 class="h2">Guest <em>list</em></h2><p class="body">Every guest of this cruise, who has signed in, and changes to names and staterooms are on the Guests page.</p><div class="acts"><button class="cw-btn" data-c="nav" data-s="guests">Open the guests</button></div>` : ""}
    <h2 class="h2">Start <em>over</em></h2><p class="body">Both only change the draft of this cruise. Nothing reaches guests until you publish.</p>
    <div class="acts"><button class="cw-btn out" data-c="blank">Start with an empty program</button><button class="cw-btn out" data-c="loadsample">Load the sample program</button></div>
    <h2 class="h2">Cruise <em>file</em></h2><p class="body">One file holds a whole cruise: ports, times, every event. Save it to keep this cruise, or open a saved one to bring it into the draft of this cruise.</p>
    <div class="acts"><button class="cw-btn out" data-c="export">Save this cruise as a file</button><button class="cw-btn out" data-c="import">Open a cruise file</button><input type="file" id="sfFile" accept=".js,.json,application/json,text/javascript" hidden></div>
    ${off ? `<h2 class="h2">Take it <em>off the list</em></h2><p class="body">Guests never see this cruise again and it leaves this list. Its ratings and counts stay in the database.</p><div class="acts"><button class="cw-btn out" data-c="rmcruise">Take this cruise off the list</button></div>` : ""}${live ? shipsHTML() : ""}</div>`;
}
/* ---------- The guest list (manifest) of a cruise. With a list, guests open this cruise by typing their name and stateroom
   number. An Excel table is read here in the browser (site/guestlist.js). A PDF, a photo or a table that cannot be read here goes
   to the AI, without email addresses and long numbers. The team always checks the list before it is saved. ---------- */
const GL = {sid:"", loading:"", saved:null, edit:null, look:[], file:"", busy:""};
async function loadGuests(force){
  const sid = S.cur; if (!LIVE() || (!force && (GL.sid === sid || GL.loading === sid))) return; GL.loading = sid;
  try { const r = await TC.api("GET", "guests?sid=" + encodeURIComponent(sid)); if (S.cur !== sid) return; if (GL.sid !== sid){ GL.edit = null; GL.look = []; } GL.sid = sid; GL.saved = r; } catch(e){ if (e.status === 401) return signedOut(); GL.sid = sid; GL.saved = null; } finally { GL.loading = ""; }
  if (section === "settings" || section === "feedback" || section === "guests") renderMain(null, true);
}
function guestListHTML(c){
  const H2 = `<h2 class="h2" id="glTop">Guest <em>list</em></h2>`;
  if (!c || c.kind !== "published") return `${H2}<p class="body">Publish this cruise first. Then add its guest list, and guests sign in with their name and stateroom number.</p>`;
  if (GL.sid !== S.cur){ loadGuests(); return `${H2}<p class="cw-hint">Loading the guest list</p>`; }
  const pick = `<input type="file" id="glFile" accept=".xlsx,.xls,.xlsm,.csv,.pdf,image/jpeg,image/png,image/webp" hidden>`, l = GL.saved && GL.saved.list, d = (GL.saved && GL.saved.done) || {};
  if (GL.busy) return `${H2}<p class="cw-hint">${esc(GL.busy)}</p>`;
  if (GL.edit){ const bad = GL.edit.filter(g => !g.name.trim() || !/\d/.test(g.room)).length, ok = GL.edit.length - bad;
    return `${H2}<p class="body"><b>Please check the list.</b> ${ok} ${ok === 1 ? "guest" : "guests"} can sign in.${bad ? ` ${bad} without a stateroom ${bad === 1 ? "stands" : "stand"} first. Add the number, or they cannot sign in.` : ""} Nothing is saved yet.</p>
      ${GL.look.length ? `<ul class="cw-list warn">${lis(GL.look, 8)}</ul>` : ""}
      <table class="mx gl"><thead><tr><th>Guest</th><th>Stateroom</th><th><span class="vh">Remove</span></th></tr></thead><tbody>${GL.edit.map((g, i) => `<tr class="${!g.name.trim() || !/\d/.test(g.room) ? "bad" : ""}"><td><input class="in" data-gl="name" data-i="${i}" maxlength="120" aria-label="Name of guest ${i + 1}" value="${esc(g.name)}"></td><td><input class="in" data-gl="room" data-i="${i}" maxlength="20" aria-label="Stateroom of guest ${i + 1}" value="${esc(g.room)}"></td><td class="r"><button class="cw-link red" data-c="glrm" data-i="${i}">Remove</button></td></tr>`).join("")}</tbody></table>
      <div class="acts"><button class="cw-btn" data-c="glsave">Save and switch on sign in</button><button class="cw-btn out" data-c="gladd">Add a guest</button><button class="cw-link" data-c="glcancel">Cancel</button></div>`; }
  if (!l) return `${H2}<p class="body">No guest list yet, so this cruise opens for everyone who has the link. With a list, guests type any part of their name and their stateroom number once, and the KPI page shows how many took part. Choose the manifest or the rooming list: Excel, PDF or a photo. Only names and stateroom numbers are kept, and they are deleted 30 days after the cruise.</p>
    <div class="acts"><button class="cw-btn" data-c="glpick">Choose the guest list</button>${pick}</div>`;
  const n = l.length, has = k => l.filter(g => d[g.id] && d[g.id][k]).length;
  return `${H2}<p class="body"><b>${n} ${n === 1 ? "guest" : "guests"}. Sign in is on.</b> ${has("in")} signed in so far. Saved by ${esc(GL.saved.by || "the team")}, ${esc(dayClock(GL.saved.at))}. Deleted 30 days after the cruise.</p>
    <div class="acts"><button class="cw-btn" data-c="glpick">Choose a new list</button><button class="cw-btn out" data-c="gledit">Change the list</button><button class="cw-btn out" data-c="glshow">Who has signed in</button><button class="cw-link red" data-c="gloff">Remove the list</button>${pick}</div>`;
}
async function readGuests(f){
  if (!f || GL.busy) return; const ext = (f.name.split(".").pop() || "").toLowerCase(); GL.busy = "Reading the guest list."; renderMain(null, true);
  let list = [], look = [];
  try {
    let text = "", images = [];
    if (["xlsx","xls","xlsm","csv"].includes(ext)){
      await Promise.all([lib("lib/xlsx.full.min.js"), lib("guestlist.js")]); const wb = XLSX.read(await f.arrayBuffer(), {type:"array"}), named = wb.SheetNames.map(s => [s, XLSX.utils.sheet_to_json(wb.Sheets[s], {header:1, raw:false, defval:""})]);
      const r = TCGL.sheets(named); list = r.list; look = r.look;
      if (!list.some(g => g.room)){ list = []; const some = wb.SheetNames.filter(s => /manif|room|guest|pax|passenger|cabin/i.test(s)); for (const s of (some.length ? some : wb.SheetNames).slice(0, 4)) text += `\n# ${s}\n` + XLSX.utils.sheet_to_csv(wb.Sheets[s], {blankrows:false}); }
    } else { await lib("guestlist.js"); const out = {texts:[], images:[], notes:[]}; await readFile(f, out); if (out.notes.length) throw new Error(out.notes[0]); text = out.images.length ? "" : out.texts.join("\n").replace(/^--- File: .*? ---/, ""); images = (await Promise.all(out.images.slice(0, 5).map(shrink))).filter(x => x && x.data); }
    if (!list.length){
      if (!S.ai) throw new Error("This file could not be read as a table, and the AI is not switched on. Use an Excel file with the columns Stateroom, First Name and Last Name.");
      GL.busy = "The AI is reading the guest list. This takes up to half a minute."; renderMain(null, true);
      const clean = TCGL.hush(text), r = await TC.api("POST", "guests/read", {text:clean, images}); list = r.list; if (r.say) look.push(r.say);
      /* a name the AI returns has to be in the file. If it is not, the team is told to look */
      const flat = v => String(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), hay = flat(clean); if (text) for (const g of list) if (!flat(g.name).split(/[^a-z0-9]+/).filter(w => w.length > 1).every(w => hay.includes(w))) look.push(`${g.name}: this name is not in the file as it stands here. Please check it.`);
      look.push("Read by the AI. Please compare it with the file.");
    }
    if (!list.length) throw new Error("No guests were found in this file. It needs names and stateroom numbers.");
    const old = (GL.saved && GL.saved.list) || [], key = g => (g.name + "|" + g.room).toLowerCase(), seen = new Set(), twice = list.filter(g => seen.has(key(g)) || !seen.add(key(g)));
    if (twice.length) look.push(`${twice.length} ${twice.length === 1 ? "guest is" : "guests are"} in the file twice and ${twice.length === 1 ? "was" : "were"} taken once: ${twice.slice(0, 4).map(g => g.name).join(", ")}.`);
    seen.clear(); list = list.filter(g => !seen.has(key(g)) && seen.add(key(g))).map(g => { const o = old.find(x => key(x) === key(g)); return {...g, ...(o ? {id:o.id} : {})}; });
    const want = P().guests; if (want && Math.abs(want - list.length) > 0) look.push(`The cruise settings say ${want} guests, the file has ${list.length}.`);
    GL.edit = list.sort((a, b) => (/\d/.test(a.room) ? 1 : 0) - (/\d/.test(b.room) ? 1 : 0) || a.room.localeCompare(b.room, "en", {numeric:true})); GL.look = look; GL.file = f.name;
  } catch(e){ if (e.status === 401) return signedOut(); toast(e.message || "The file could not be read."); }
  finally { GL.busy = ""; renderMain(null, true); }
}
async function saveGuests(b){
  const good = GL.edit.filter(g => g.name.trim() && /\d/.test(g.room)), left = GL.edit.length - good.length; if (!good.length){ toast("No guest has both a name and a stateroom."); return; }
  if (!sure(b, left ? `Click again to save ${good.length}, without the ${left} that ${left === 1 ? "is" : "are"} not complete` : `Click again to save ${good.length} guests`)) return;
  try { await TC.api("PUT", "guests?sid=" + encodeURIComponent(S.cur), {list:good, file:GL.file}); GL.edit = null; GL.look = []; GP.ed = null; await loadGuests(true); await loadWorkspace(true); renderAll(); toast(`${good.length} guests saved. Sign in is on for this cruise.`); }
  catch(e){ if (e.status === 401) return signedOut(); toast(e.message); }
}
const doneTxt = (d, id, k) => d[id] && d[id][k] ? "Yes" : `<span class="n">Not yet</span>`;
/* ---------- The Guests page: every guest of the open cruise, by stateroom. Management and admin change a name, move a guest to
   another stateroom, add or remove a guest, one at a time. Each change is saved at once, after a second click, and a guest keeps
   their sign in through any change. The ship team sees the same page without the buttons. ---------- */
const GP = {q:"", show:"all", ed:null, add:null, crew:null, crewAt:0};
/* The crew code: crew members type it on the sign in page of the guest app (Crew, at the bottom). Their phone then opens every
   cruise and is never asked for feedback. Management and admin set a new code; the old one stops working at once. */
async function loadCrewCode(force){ if (!LIVE() || (!force && Date.now() - GP.crewAt < 60000)) return; GP.crewAt = Date.now();
  try { GP.crew = await TC.api("GET", "crewcode?ship=" + encodeURIComponent(S.ship)); } catch(e){ GP.crew = {code:"", err:1}; } if (section === "guests") renderMain(null, true); }
function crewCodeHTML(){
  if (!LIVE()) return ""; if (!GP.crew){ loadCrewCode(); return ""; } const edit = canGuests();
  return `<h2 class="h2">Crew <em>sign in</em></h2><p class="body">The crew open the daily program on the same sign in page as guests. They are not on the guest list and not counted in the numbers.</p>
    <dl class="gp-pin"><div><dt class="caps">Stateroom</dt><dd>400</dd></div><div><dt class="caps">Name</dt><dd>crew</dd></div></dl>
    ${edit ? `<div class="acts"><button class="cw-btn out" data-c="crewnew">Sign out every crew phone</button></div><p class="cw-hint">Use it when a crew phone should no longer open the program. The crew sign in again with 400 and crew.</p>` : ""}`;
}

const canGuests = () => ["management", "admin"].includes(TC.role);
const roomNums = r => (String(r).match(/\d{1,4}/g) || []).join(" + ") || String(r);
const roomSort = (a, b) => (+((a.room.match(/\d+/) || [0])[0]) - +((b.room.match(/\d+/) || [0])[0])) || a.room.localeCompare(b.room) || a.name.localeCompare(b.name);
function guestsHTML(){
  const c = cruiseOf(S.cur), head = `<span class="caps">Guests</span><h1>Guests on <em>board</em></h1>`;
  if (!LIVE()) return `<div class="pg">${head}<p class="rp-lede">Guest lists work on the live site only.</p></div>`;
  if (!c || c.kind !== "published") return `<div class="pg">${head}<p class="rp-lede">Publish this cruise first. Then add its guest list here.</p></div>`;
  if (GL.sid !== S.cur){ loadGuests(); return `<div class="pg">${head}<p class="cw-hint">Loading the guests</p></div>`; }
  if (GL.busy) return `<div class="pg">${head}<p class="rp-lede">${esc(GL.busy)}</p></div>`;
  if (GL.edit) return `<div class="pg gp">${head}${guestListHTML(c)}</div>`;      /* a new file is being checked before it is saved */
  const r = GL.saved, l = (r && r.list) || [], d = (r && r.done) || {}, edit = canGuests(), pick = `<input type="file" id="glFile" accept=".xlsx,.xls,.xlsm,.csv,.pdf,image/jpeg,image/png,image/webp" hidden>`;
  if (!l.length) return `<div class="pg gp">${head}<p class="rp-lede">No guest list for ${esc(cruiseLabel(c))} yet, so this cruise opens for everyone who has the link.</p>
    <p class="body">With a list, guests type their stateroom number and any part of their name once. Choose the manifest or the rooming list: Excel, PDF or a photo. Only names and stateroom numbers are kept, and they are deleted 30 days after the cruise.</p>
    ${edit ? `<div class="acts"><button class="cw-btn" data-c="glpick">Choose the guest list</button>${pick}</div>` : `<p class="cw-hint">Management adds the guest list.</p>`}${crewCodeHTML()}</div>`;
  const has = (g, k) => !!(d[g.id] && d[g.id][k]), nIn = l.filter(g => has(g, "in")).length, rooms = new Set(l.map(g => roomNums(g.room))).size;
  const q = GP.q.trim().toLowerCase(), hit = g => (!q || g.name.toLowerCase().includes(q) || (g.alt || "").toLowerCase().includes(q) || roomNums(g.room).includes(q)) && (GP.show === "all" || (GP.show === "in") === has(g, "in"));
  const rows = [...l].sort(roomSort).filter(hit), mark = (g, k) => has(g, k) ? `<td class="ok">Yes</td>` : `<td class="n">Not yet</td>`;
  const inp = (k, v, lab, w) => `<input class="in" data-ge="${k}" value="${esc(v || "")}" maxlength="${k === "room" ? 20 : k === "alt" ? 60 : 120}" aria-label="${lab}" placeholder="${lab}"${w ? ` style="width:${w}"` : ""}>`;
  const edRow = (g, isNew) => `<tr class="ged" data-id="${esc(g.id || "")}"><td>${inp("room", GP.ed.room, "Stateroom")}</td><td>${inp("name", GP.ed.name, "Full name")}${inp("alt", GP.ed.alt, "Also answers to, e.g. Cathy")}</td>
    <td colspan="4" class="r"><button class="cw-btn" data-c="gesave">${isNew ? "Add this guest" : "Save"}</button><button class="cw-link" data-c="gecancel">Cancel</button></td></tr>`;
  let prev = "", body = "";
  if (GP.ed && GP.ed.isNew) body += edRow({}, true);
  for (const g of rows){ const rn = roomNums(g.room), first = rn !== prev; prev = rn;
    if (GP.ed && GP.ed.id === g.id){ body += edRow(g); continue; }
    body += `<tr class="${first ? "first" : ""}"><td class="rm">${first ? `<b>${esc(rn)}</b>${/suite/i.test(g.room) ? "<small>Suite</small>" : ""}` : ""}</td><th>${esc(g.name)}${g.alt ? `<small>Also answers to ${esc(g.alt)}</small>` : ""}</th>${mark(g, "in")}${mark(g, "mid")}${mark(g, "end")}
      ${edit ? `<td class="r"><button class="cw-link" data-c="geedit" data-id="${esc(g.id)}">Edit</button><button class="cw-link" data-c="gemove" data-id="${esc(g.id)}">Move</button><button class="cw-link red" data-c="germ" data-id="${esc(g.id)}">Remove</button></td>` : ""}</tr>`; }
  if (!rows.length && !(GP.ed && GP.ed.isNew)) body = `<tr><td colspan="6" class="cw-hint">No guest matches “${esc(GP.q)}”.</td></tr>`;
  const chip = (k, t) => `<button class="gp-chip" data-c="geshow" data-v="${k}" aria-pressed="${GP.show === k}">${t}</button>`;
  return `<div class="pg gp">${head}<p class="rp-lede">${esc(cruiseLabel(c))}, ${l.length} guests in ${rooms} staterooms.</p>
    <dl class="gp-facts"><div><dt class="caps">On the list</dt><dd>${l.length}</dd></div><div><dt class="caps">Signed in</dt><dd>${nIn}</dd></div><div><dt class="caps">Not yet</dt><dd>${l.length - nIn}</dd></div><div><dt class="caps">Mid-cruise done</dt><dd>${l.filter(g => has(g, "mid")).length}</dd></div><div><dt class="caps">Survey done</dt><dd>${l.filter(g => has(g, "end")).length}</dd></div></dl>
    <div class="gp-bar"><input class="in gp-q" id="gpQ" type="search" placeholder="Search a name or a stateroom" value="${esc(GP.q)}" aria-label="Search a name or a stateroom">${chip("all", "Everyone")}${chip("out", "Not signed in")}${chip("in", "Signed in")}${edit ? `<button class="cw-btn" data-c="geadd">Add a guest</button>` : ""}</div>
    <table class="mx gp-t"><colgroup><col class="c-rm"><col><col class="c-st"><col class="c-st"><col class="c-st">${edit ? `<col class="c-act">` : ""}</colgroup><thead><tr><th>Stateroom</th><th>Guest</th><th>Signed in</th><th>Mid-cruise</th><th>Survey</th>${edit ? `<th><span class="vh">Change</span></th>` : ""}</tr></thead><tbody>${body}</tbody></table>
    <p class="cw-hint gp-note">Guests sign in with the stateroom number and any part of the name, or what they also answer to. A change counts from the next sign in. A guest who already signed in stays signed in.</p>
    ${crewCodeHTML()}
    ${edit ? `<h2 class="h2">The whole <em>list</em></h2><p class="body">Saved by ${esc(r.by || "the team")}, ${esc(dayClock(r.at))}${r.file ? `, from ${esc(r.file)}` : ""}. Deleted 30 days after the cruise.</p>
    <div class="acts"><button class="cw-btn out" data-c="glpick">Replace with a new file</button><button class="cw-link red" data-c="gloff">Remove the whole list</button>${pick}</div>` : ""}</div>`;
}
async function guestSave(b, next, label, done){
  if (!sure(b, label)) return;
  const list = next.map(g => ({name:g.name, room:g.room, ...(g.alt ? {alt:g.alt} : {}), ...(g.id ? {id:g.id} : {})}));
  try { await TC.api("PUT", "guests?sid=" + encodeURIComponent(S.cur), {list, file:(GL.saved && GL.saved.file) || ""}); GP.ed = null; await loadGuests(true); renderMain(null, true); toast(done); }
  catch(e){ if (e.status === 401) return signedOut(); toast(e.message); }
}
function guestSheet(){
  const r = GL.saved; if (!r || !r.list) return; const d = r.done || {}, l = [...r.list].sort((a, b) => a.room.localeCompare(b.room, "en", {numeric:true}));
  TC.sheet("Guests", `<div><h2 id="dlgTitle">Who took <em>part</em></h2><p class="lede">It shows who answered, never what they answered.</p></div><table class="mx gs"><thead><tr><th>Guest</th><th>Signed in</th><th>Mid-cruise</th><th>Survey</th></tr></thead><tbody>${l.map(g => `<tr><th>${esc(g.name)}<small>Stateroom ${esc(g.room)}</small></th><td>${doneTxt(d, g.id, "in")}</td><td>${doneTxt(d, g.id, "mid")}</td><td>${doneTxt(d, g.id, "end")}</td></tr>`).join("")}</tbody></table><button class="btn out" data-act="close">Close</button>`);
}
/* On the KPI page: how many of the guests on the list took part. Only for a cruise with a guest list. */
function partHTML(isDemo){
  const p = isDemo ? null : S.part; if (!p || !p.guests || fbDay !== "all") return ""; const cell = (label, n) => `<div><dt class="caps">${label}</dt><dd>${n}<small>${Math.round(n / p.guests * 100)}%</small></dd></div>`;
  return `<section class="rp-part"><h2 class="h2">Who took <em>part</em></h2><dl class="facts rp-combined"><div><dt class="caps">On the guest list</dt><dd>${p.guests}<small>guests</small></dd></div>${cell("Signed in", p.in)}${cell("Mid-cruise done", p.mid)}${cell("Survey done", p.end)}</dl>${me().edit && GL.sid === S.cur && GL.saved && GL.saved.list ? `<div class="acts"><button class="cw-link" data-c="glshow">Show the guests</button></div>` : ""}</section>`;
}
function teamHTML(){
  const y = '<td>Yes</td>', n = '<td class="n">No</td>', v = '<td>View only</td>';
  return `<div class="pg"><span class="caps">Team</span><h1>Team <em>access</em></h1><p class="rp-lede">Who can sign in here, and what each person can do. Each person gets the level that fits the job.</p>
    ${LIVE() ? `<h2 class="h2">The <em>team</em></h2>${peopleHTML()}${aiKeyHTML()}`
      : `<h2 class="h2">How people <em>sign in</em></h2><p class="body"><b>In this preview</b> a demo PIN decides the level.</p><p class="body"><b>On the live site</b> every person signs in with their own email and password. Management adds people on this page and chooses their level. Each person gets a one-time code and then chooses a password.</p>`}
    <h2 class="h2">What each level <em>can do</em></h2>
    <table class="mx"><thead><tr><th><span class="vh">What each level can do</span></th><th>Ship team</th><th>Management</th><th>Executive</th><th>Admin</th></tr></thead><tbody>
      ${S.ships.length > 1 || (LIVE() && TC.role !== "ship") ? `<tr><th>Works on</th><td>Own ship only</td><td>Whole fleet</td><td>Whole fleet</td><td>Whole fleet</td></tr>` : ""}
      <tr><th>Edit the program and publish to guests</th>${y}${y}${n}${y}</tr>
      ${LIVE() && !S.ai ? "" : `<tr><th>Assistant builds and changes the program</th>${y}${y}${n}${y}</tr>`}
      <tr><th>Guests: see every guest and who signed in</th>${y}${y}${n}${y}</tr>
      <tr><th>Guests: add, change, move or remove a guest</th>${n}${y}${n}${y}</tr>
      <tr><th>Feedback (KPI)</th>${y}${y}${v}${y}</tr>
      ${S.ships.length > 1 ? `<tr><th>KPI of the whole fleet</th>${n}${y}${v}${y}</tr>` : ""}
      <tr><th>Mark low ratings as handled</th>${y}${y}${n}${y}</tr>
      <tr><th>Share the app with guests: code and link</th>${y}${y}${n}${y}</tr>
      <tr><th>Cruise settings</th>${n}${y}${n}${y}</tr>
      <tr><th>Add people and set their level</th>${n}${y}${n}${y}</tr>
      <tr><th>Insights: what guests open and tap</th>${n}${n}${v}${y}</tr>
      ${LIVE() ? `<tr><th>Client brand of a cruise, and the list of ships</th>${n}${n}${n}${y}</tr>` : ""}
      </tbody></table>
    <h2 class="h2">Admin and <em>master admin</em></h2>
    <p class="body"><b>Master admin:</b> one person only. Gives and removes admin access, can remove anyone, and is the only one who enters the Claude API key that powers the AI in this app. This access cannot be removed.</p>
    <p class="body"><b>Admin:</b> as many as needed. Everything in the Admin column above. Admins cannot remove or change each other.</p>
    <p class="body">Sign in is hidden from guests on phones. Add <b>#crew</b> to the end of the guest address, or use the small Team link at the bottom of the page on a laptop.</p></div>`;
}

/* ---------- KPIs: typeset like a report ---------- */
function demoFeedback(){
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pool = {
    "Food and dining":{5:"Wonderful dinner, the service was perfect.",4:"Lovely lunch, a little slow at the end.",3:"Coffee at breakfast was lukewarm.",2:"Waited a long time for drinks at dinner.",1:"My dinner arrived cold."},
    "Cleanliness":{5:"Our stateroom is spotless every day.",4:"",3:"",2:"Room was not made up until late afternoon.",1:""},
    "Stateroom":{5:"",4:"Very comfortable bed.",3:"The bathroom fan is a little loud.",2:"",1:"Air conditioning in our room does not work."},
    "Service and crew":{5:"Best crew we have sailed with.",4:"Friendly and quick at reception.",3:"",2:"Nobody answered the phone at reception last night.",1:""},
    "Excursions":{5:"Our guide this morning was excellent.",4:"Great tour, the bus was a bit late.",3:"The walk was long for some of us.",2:"Too little free time after the tour.",1:""},
    "Entertainment":{5:"The evening show was so much fun.",4:"Loved the live music in the lounge.",3:"Music in the lounge was a little loud.",2:"",1:""}};
  const out = [], seen = new Set(), days = P().days, last = Math.max(1, Math.min(days.length, dayNow(P()) >= 0 ? dayNow(P()) + 1 : days.length));
  for (let i = 0; i < 46; i++){ const x = r(), rating = x < .5 ? 5 : x < .78 ? 4 : x < .9 ? 3 : x < .97 ? 2 : 1, day = 1 + Math.floor(r() * last), topic = AREAS[Math.floor(r() * AREAS.length)];
    let text = pool[topic][rating] || ""; if ((rating >= 4 && r() < .35) || seen.has(text)) text = ""; if (text) seen.add(text);
    out.push({sample:true, id:"s" + i, rating, topic, text, day, port:days[day-1].port, ts:Date.now() - Math.floor(r() * 36e5 * 40)}); }
  for (let i = 0; i < 19; i++){ const x = r(), day = 1 + Math.floor(r() * last); out.push({sample:true, kind:"recommend", rating: x < .62 ? (r() < .5 ? 10 : 9) : x < .85 ? (r() < .5 ? 8 : 7) : 3 + Math.floor(r() * 4), topic:"", text:"", day, port:days[day-1].port, ts:Date.now() - Math.floor(r() * 36e5 * 40)}); }
  for (let i = 0; i < 24; i++){ const day = days.length, port = days[day-1].port, ts = Date.now() - Math.floor(r() * 36e5 * 20), one = () => { const x = r(); return x < .6 ? 5 : x < .88 ? 4 : x < .97 ? 3 : 2; }, set = "g" + i, named = i % 3 === 0 ? {guest:"Example guest", room:String(201 + i)} : {};
    for (const a of AREAS) if (r() < .92) out.push({sample:true, id:set + a, kind:"survey", set, rating:one(), topic:a, text:"", day, port, ts, ...named});
    out.push({sample:true, id:set, set, rating:one(), topic:WHOLE, text:["A wonderful week. Thank you to the whole crew.","We will be back next year.","Please add more free time in the ports."][i] || "", day, port, ts, ...named}); }
  return out.sort((a,b) => b.ts - a.ts);
}
function stats(list){
  const n = list.length, sum = list.reduce((a,f) => a + (+f.rating||0), 0), dist = [0,0,0,0,0,0], byTopic = {}, byDay = {};
  for (const f of list){ const r = Math.min(5, Math.max(1, Math.round(+f.rating||0))); dist[r]++; const t = str(f.topic, 60) || "Other"; (byTopic[t] = byTopic[t] || {n:0,s:0}); byTopic[t].n++; byTopic[t].s += r; const d = +f.day || 0; (byDay[d] = byDay[d] || {n:0,s:0}); byDay[d].n++; byDay[d].s += r; }
  return {n, avg: n ? sum/n : 0, dist, byTopic, byDay, happy: n ? (dist[4]+dist[5])/n : 0, low: dist[1]+dist[2]};
}
const starsTxt = r => "★".repeat(r) + "☆".repeat(5-r);
const when = ts => ts ? new Date(ts).toLocaleString("en-US",{weekday:"short",hour:"numeric",minute:"2-digit"}) : "";
const TIP = t => `<button class="tip" type="button" aria-label="${esc(t)}" data-tip="${esc(t)}">i</button>`;
const TIPS = {
  sat:"The share of ratings that are 4 or 5 stars. This is the classic guest satisfaction score, also called CSAT.",
  avg:"All star ratings added up and divided by how many there are. 5 is the best.",
  nps:"Guests answer one question: how likely are you to recommend us, from 0 to 10. The score is the share who answer 9 or 10, minus the share who answer 0 to 6. It runs from -100 to +100. Also called NPS.",
  n:"How many star ratings guests have sent: the quick feedback, and the overall rating of every survey. More ratings make every other number here more reliable.",
  open:"Ratings of 1 or 2 stars, also in the survey, and low answers to the mid-cruise question, that nobody on the team has marked as handled yet. Reaching the guest while still on board is what turns these around."};
function fbData(){
  if (LIVE()){ if (!S.fb) return {loading:true}; return S.fb.length || !S.example ? {all:S.fb, demo:false} : {all:demoFeedback(), demo:true}; }
  return TC.feedback.length ? {all:TC.feedback, demo:false} : {all:demoFeedback(), demo:true};
}
const npsOf = l => l.length ? Math.round((l.filter(f => +f.rating >= 9).length - l.filter(f => +f.rating <= 6).length) / l.length * 100) : null;
/* A printed report says what it is and when it was made. The line is filled in at the moment of printing. */
const stampPrint = () => { for (const el of document.querySelectorAll(".rp-asof")) el.textContent = "Guest feedback report, " + new Date().toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}) + ", " + clock(Date.now()); };
window.addEventListener("beforeprint", stampPrint);
const signed = v => (v > 0 ? "+" : "") + v;
/* A sailing nobody has published from the workspace yet is known to the server by its short name only. The one on screen has its real name in the program. */
const mineSail = x => x.sid === SID() && (!x.title || x.title === x.sid);
const sailName = x => mineSail(x) ? P().title || x.sid : x.title || x.sid, sailStart = x => x.start || (mineSail(x) ? P().start : "") || "";
/* The mid-cruise question on the KPIs page: the average answer, how many guests answered, and how they answered. */
const PULSE_WORDS = ["", "Not at all", "Not really", "It is okay", "Yes", "Very much"];
function pulseHTML(pl, isDemo, bar){
  const day = TC.pulseDay(P()), n = pl.length, days = P().days, g = P().guests; if (isDemo || (!n && (!day || fbDay !== "all"))) return "";
  const dist = [0,0,0,0,0,0]; let sum = 0; for (const f of pl){ const r = Math.min(5, Math.max(1, Math.round(+f.rating || 0))); dist[r]++; sum += r; }
  const mx = Math.max(1, ...dist.slice(1)), when = day ? `day ${day}${days[day-1] && days[day-1].port ? ", " + esc(days[day-1].port) : ""}` : "";
  return `<div class="rp-cols rp-pulse"><section><h2 class="h2">Mid-cruise <em>question</em></h2>
      <p class="cw-hint">"Are you enjoying your journey?"${day ? ` Asked on every guest phone on ${when}${TC.pulseEnd(P()) > day ? `, and until day ${TC.pulseEnd(P())} on phones that have not answered` : ""}.` : ""}</p>
      ${n ? `<dl class="facts"><div><dt class="caps">Average answer</dt><dd>${(sum / n).toFixed(1)}<small>of 5</small></dd></div><div><dt class="caps">Yes or very much</dt><dd>${Math.round((dist[4] + dist[5]) / n * 100)}%</dd></div><div><dt class="caps">Answers</dt><dd>${n}${g && fbDay === "all" ? `<small>of ${esc(g)} guests</small>` : ""}</dd></div></dl>` : `<p class="body">No answers yet.</p>`}</section>
    <section><h2 class="h2">How guests <em>answered</em></h2>${n ? [5,4,3,2,1].map(r => bar(PULSE_WORDS[r], dist[r], mx, `${dist[r]}<small>${Math.round(dist[r] / n * 100)}%</small>`, `${dist[r]} answered ${PULSE_WORDS[r]}`)).join("") : `<p class="cw-hint">The answers appear here the moment a guest taps a face.</p>`}</section></div>`;
}
/* The survey at the end of the cruise: how many guests answered, the cruise overall, and the six areas, the best one first. */
function surveyHTML(rows, rl, bar){
  const all = rows.filter(f => f.kind !== "survey"), sets = new Set(rows.map(f => f.set)).size, g = P().guests, by = stats(rows.filter(f => f.kind === "survey")).byTopic, days = P().days, from = TC.endFrom(P()) + 1;
  if (!sets && fbDay !== "all" && +fbDay < from) return "";
  const avg = all.length ? all.reduce((s, f) => s + (+f.rating || 0), 0) / all.length : 0, named = new Set(all.filter(f => f.guest).map(f => f.set)).size, rec = npsOf(rl.filter(f => f.set));
  const areas = Object.entries(by).sort((a, b) => b[1].s / b[1].n - a[1].s / a[1].n);
  return `<div class="rp-cols rp-survey"><section><h2 class="h2">End of cruise <em>survey</em></h2>
      <p class="cw-hint">Guests can answer it from day ${from}${days[from - 1] && days[from - 1].port ? ", " + esc(days[from - 1].port) : ""}, until 48 hours after the cruise.</p>
      ${sets ? `<dl class="facts"><div><dt class="caps">Overall</dt><dd>${avg.toFixed(1)}<small>of 5</small></dd></div><div><dt class="caps">Guests answered</dt><dd>${sets}${g && fbDay === "all" ? `<small>${Math.round(sets / g * 100)}% of ${esc(g)} guests</small>` : `<small>&nbsp;</small>`}</dd></div><div><dt class="caps">Recommend score</dt><dd>${rec === null ? "n/a" : signed(rec)}<small>${named} with a name</small></dd></div></dl>` : `<p class="body">No answers yet.</p>`}</section>
    <section><h2 class="h2">What they <em>rated</em></h2>${areas.length ? areas.map(([t, v]) => bar(t, v.s / v.n, 5, `${(v.s / v.n).toFixed(1)}<small>${v.n}</small>`, `${t}: ${(v.s / v.n).toFixed(2)} of 5 from ${v.n} guests`)).join("") : `<p class="cw-hint">The six areas appear here with the first survey.</p>`}</section></div>`;
}
/* Everything side by side, in the order guests are asked, and the result of all of it together. Every answer here is 1 to 5,
   so the combined result is the average of every quick rating, every mid-cruise answer and the overall rating of every survey. */
function combinedHTML(list, pl, isDemo){
  const sum = l => l.reduce((s, f) => s + Math.min(5, Math.max(1, Math.round(+f.rating || 0))), 0), qk = list.filter(f => !f.set), sv = list.filter(f => f.set), all = list.length + pl.length; if (!all) return "";
  const cell = (label, l, one, many) => `<div><dt class="caps">${label}</dt><dd>${l.length ? (sum(l) / l.length).toFixed(1) : "n/a"}<small>${l.length} ${l.length === 1 ? one : many}</small></dd></div>`;
  return `<dl class="facts rp-combined">${cell("Quick feedback", qk, "rating", "ratings")}${cell("Mid-cruise question", pl, "answer", "answers")}${cell("End of cruise survey", sv, "guest", "guests")}<div><dt class="caps">Combined result</dt><dd>${((sum(list) + sum(pl)) / all).toFixed(1)}<small>of 5, from ${all} ${all === 1 ? "answer" : "answers"}</small></dd></div></dl>`;
}
/* Who wrote it: only a survey can carry a name, and only if the guest chose so. */
const whoTxt = f => f.guest ? `${f.guest}${f.room ? ", stateroom " + f.room : ""}` : f.set ? "Anonymous" : "";
/* The low answers of one survey belong to one guest: they are one follow up, with every low area named and the guest's comment. */
function groupLows(lows, all){
  const out = [], seen = {};
  for (const f of lows){ if (!f.set){ out.push(f); continue; } const s = seen[f.set]; if (s){ s.low.push(f); if (!f.handledAt) s.handledAt = null; continue; }
    const o = all.find(x => x.set === f.set && x.kind === "rating") || {}, g = seen[f.set] = {...f, kind:"set", low:[f], text:o.text || ""}; out.push(g); }
  return out;
}
function kpiHTML(){
  if (LIVE() && isFleet()) return fleetHTML();
  const data = fbData(); if (data.loading){ loadFeedback(); return `<div class="rp"><p class="cw-hint">Loading guest feedback</p></div>`; }
  const isDemo = data.demo, inDay = f => fbDay === "all" || String(f.day) === fbDay, days = P().days, g = P().guests;
  /* Three kinds of answers: star ratings, the recommend question, and the mid-cruise question (pulse). The mid-cruise answers
     have their own block and are not part of the star numbers. A low one (1 or 2) is followed up like a low rating. */
  const isStar = f => f.kind !== "recommend" && f.kind !== "pulse" && f.kind !== "survey";      /* the overall rating of a survey is a star rating, its six areas have their own block */
  const list = data.all.filter(f => isStar(f) && inDay(f)), rl = data.all.filter(f => f.kind === "recommend" && inDay(f)), pl = data.all.filter(f => f.kind === "pulse" && inDay(f)), st = stats(list), nps = npsOf(rl);
  const svRows = data.all.filter(f => f.set && f.kind !== "recommend" && inDay(f)), qst = stats(list.filter(f => !f.set));
  const canHandle = LIVE() && me().edit && !isDemo, lows = groupLows(data.all.filter(f => f.kind !== "recommend" && inDay(f) && +f.rating <= 2), data.all), open = lows.filter(f => !f.handledAt), handled = lows.filter(f => f.handledAt);
  const bar = (label, v, max, right, tip) => `<div class="bl" title="${esc(tip)}"><span>${esc(label)}</span><i><b style="width:${max ? Math.max(0, Math.min(100, v/max*100)).toFixed(1) : 0}%"></b></i><em>${right}</em></div>`;
  const topics = Object.entries(qst.byTopic).sort((a,b) => b[1].s/b[1].n - a[1].s/a[1].n), maxDist = Math.max(1, ...st.dist.slice(1));
  const dn = Object.keys(st.byDay).map(Number).filter(Boolean).sort((a,b) => a - b), dAvg = n => st.byDay[n].s / st.byDay[n].n;
  const delta = fbDay === "all" && dn.length > 1 ? dAvg(dn.at(-1)) - dAvg(dn.at(-2)) : null;
  const trend = delta === null ? "" : Math.abs(delta) < .05 ? ` Day ${dn.at(-1)} is level with day ${dn.at(-2)}.` : ` Day ${dn.at(-1)} is ${delta > 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)} on day ${dn.at(-2)}.`;
  const who = f => whoTxt(f) ? `<small class="who">${esc(whoTxt(f))}</small>` : "";
  const head = f => f.kind === "set" ? `<span class="caps"><span><b>Survey</b>&nbsp; ${f.low.map(x => `${esc(x.topic === WHOLE ? "Overall" : x.topic)} ${Math.round(+x.rating)} of 5`).join(", ")}</span><span>Day ${esc(f.day||"")}${f.port ? ", " + esc(f.port) : ""}</span></span>${f.low.filter(x => x.kind === "survey" && x.text).map(x => `<p>${esc(x.topic)}: ${esc(x.text)}</p>`).join("")}${f.text ? `<p>${esc(f.text)}</p>` : ""}${who(f)}` : `<span class="caps"><span>${f.kind === "pulse" ? `<b>${Math.round(+f.rating)||0} of 5</b>` : `<b aria-label="${f.rating} of 5 stars">${starsTxt(Math.round(+f.rating)||0)}</b>`}&nbsp; ${esc(f.kind === "pulse" ? "Mid-cruise question, " + (PULSE_WORDS[Math.round(+f.rating)] || "") : f.set ? "End of cruise survey" + (f.kind === "survey" ? ", " + f.topic : "") : f.topic)}</span><span>Day ${esc(f.day||"")}${f.port ? ", " + esc(f.port) : ""}</span></span>${f.text ? `<p>${esc(f.text)}</p>` : ""}${who(f)}`;
  /* what is waiting, in words: star ratings, answers to the mid-cruise question, or both */
  const lowWord = L => { const p = L.filter(f => f.kind === "pulse").length, one = L.length === 1; return !p ? (one ? "low rating" : "low ratings") : p === L.length ? (one ? "low answer" : "low answers") : "low ratings and answers"; };
  const q = f => `<div class="q">${head(f)}</div>`;
  const fu = f => `<div class="q" data-id="${esc(f.id||"")}">${head(f)}${f.handledAt ? `<small class="ok">Handled by ${esc(f.handledBy || "the team")}, ${esc(dayClock(f.handledAt))}${f.handledNote ? ". " + esc(f.handledNote) : ""}${canHandle ? ` <button class="cw-link" data-c="fbreopen">Reopen</button>` : ""}</small>` : canHandle ? `<button class="cw-link" data-c="fbdone">Mark as handled</button>` : ""}</div>`;
  const latest = data.all.filter(f => f.kind !== "recommend" && inDay(f) && f.text).slice(0, 12), half = Math.ceil(latest.length/2), scope = fbDay === "all" ? "this cruise" : "day " + fbDay;
  const sail = LIVE() && !isDemo && S.sailings && S.sailings.length ? sailsHere() : null;
  const top = `${fleetTabs()}<div class="rp-top"><span class="caps">${esc(P().title || "This cruise")}</span><span class="caps rp-asof" data-keep></span>
      <div class="acts"><select class="in" data-c2="fbday" aria-label="Show which day"><option value="all">All days</option>${days.map((d,i) => `<option value="${i+1}" ${fbDay===String(i+1)?"selected":""}>Day ${i+1}, ${esc(d.port)}</option>`).join("")}</select>
        <button class="cw-link" data-c="fbcsv">Download spreadsheet</button><button class="cw-link" data-c="fbprint">Print</button>${LIVE() ? "" : `<button class="cw-link" data-c="fbai">Summarize</button>`}</div></div>`;
  if (LIVE() && me().edit) loadGuests();
  if (!st.n && !rl.length && !pl.length) return `<div class="rp">${top}<h1>No ratings for <em>${scope}</em> yet</h1><p class="rp-lede">Ratings appear here the moment a guest sends one. Nothing to set up.</p>${frLink()}${partHTML(isDemo)}${LIVE() && fbDay === "all" ? `<div class="acts"><button class="cw-btn out" data-c="fbexample">See this page with example numbers</button></div>` : ""}
    ${clientHTML()}${sail && sail.length > 1 ? compareHTML(sail) : ""}${reportsHTML("feedback")}</div>`;      /* a cruise without ratings still stands beside the others, and a report can still be checked from here */
  return `<div class="rp">${top}
    <h1>${st.n ? `Guests rate ${scope} <em>${st.avg.toFixed(1)} of 5</em>` : `Guests on <em>${scope}</em>`}</h1>
    <p class="rp-lede">${st.n} ${st.n===1?"rating":"ratings"}${g ? " from " + esc(g) + " guests on board" : ""}. ${st.n ? Math.round(st.happy*100) + "% gave 4 or 5 stars." : ""}${trend} ${open.length ? open.length + " " + lowWord(open) + (open.length===1 ? " is" : " are") + " waiting for follow up." : lows.length ? (lows.some(f => f.kind === "pulse") ? "Every low rating and answer has been handled." : "Every low rating has been handled.") : "No low ratings."}</p>
    ${frLink()}
    ${isDemo ? `<p class="rp-flag"><b>Example numbers.</b> These are not from guests. Real ratings replace them with the first one.${LIVE() ? ` <button class="cw-link" data-c="fbexample">Hide the example</button>` : ""}</p>` : ""}
    <dl class="facts five"><div><dt class="caps">Satisfaction ${TIP(TIPS.sat)}</dt><dd>${st.n ? Math.round(st.happy*100) + "%" : "n/a"}<small>4 or 5 stars</small></dd></div>
      <div><dt class="caps">Average rating ${TIP(TIPS.avg)}</dt><dd>${st.n ? st.avg.toFixed(1) : "n/a"}<small>of 5</small></dd></div>
      <div><dt class="caps">Recommend score ${TIP(TIPS.nps)}</dt><dd>${nps === null ? "n/a" : signed(nps)}<small>${rl.length} ${rl.length===1?"answer":"answers"}</small></dd></div>
      <div><dt class="caps">Ratings received ${TIP(TIPS.n)}</dt><dd>${st.n}${g && fbDay === "all" ? `<small>${(st.n / g).toFixed(1)} per guest</small>` : ""}</dd></div>
      <div class="${open.length?"warn":""}"><dt class="caps">Open follow ups ${TIP(TIPS.open)}</dt><dd>${open.length}<small>${handled.length} handled</small></dd></div></dl>
    ${combinedHTML(list, pl, isDemo)}
    ${partHTML(isDemo)}
    ${surveyHTML(svRows, rl, bar)}
    ${pulseHTML(pl, isDemo, bar)}
    <div class="rp-cols">
      <section><h2 class="h2">Quick <em>feedback</em></h2>${topics.map(([t,v]) => bar(t, v.s/v.n, 5, `${(v.s/v.n).toFixed(1)}<small>${v.n}</small>`, `${t}: ${(v.s/v.n).toFixed(2)} of 5 from ${v.n} ratings`)).join("") || `<p class="cw-hint">No quick feedback yet. Guests send it with the speech bubble at the top of the app.</p>`}</section>
      <section><h2 class="h2">How guests <em>rated</em></h2>${st.n ? [5,4,3,2,1].map(r => bar(r + (r===1?" star":" stars"), st.dist[r], maxDist, `${st.dist[r]}<small>${Math.round(st.dist[r]/st.n*100)}%</small>`, `${st.dist[r]} ratings of ${r}`)).join("") : `<p class="cw-hint">No star ratings yet.</p>`}</section>
      <section><h2 class="h2">Day by <em>day</em></h2>${dn.map((n, k) => { const v = st.byDay[n], d = days[n-1], dl = k ? dAvg(n) - dAvg(dn[k-1]) : 0; return bar(`Day ${n}${d ? ", " + d.port : ""}`, v.s/v.n, 5, `${(v.s/v.n).toFixed(1)}<small>${k && Math.abs(dl) >= .05 ? (dl > 0 ? "up " : "down ") + Math.abs(dl).toFixed(1) : v.n}</small>`, `Day ${n}: ${(v.s/v.n).toFixed(2)} of 5 from ${v.n} ratings`); }).join("") || `<p class="cw-hint">No star ratings yet.</p>`}</section>
      <section><h2 class="h2">Follow <em>up</em></h2>${lows.length ? open.map(fu).join("") + handled.map(fu).join("") : `<p class="cw-hint">No ratings of 1 or 2 stars${pl.length ? ", and no low answers to the mid-cruise question" : ""}.</p>`}</section></div>
    <section><h2 class="h2">Latest <em>comments</em></h2>${latest.length ? `<div class="rp-quotes"><div>${latest.slice(0,half).map(q).join("")}</div><div>${latest.slice(half).map(q).join("")}</div></div>` : `<p class="cw-hint">No written comments yet.</p>`}</section>
    ${clientHTML()}${sail ? compareHTML(sail) : ""}${reportsHTML("feedback")}</div>`;
}
/* Cruise by cruise: every cruise on one line, in the order they sailed, each with its change against the cruise before.
   The open cruise is marked. A click on another line opens that cruise. */
/* The numbers of the ship that is open, or of the whole fleet. The server gives a ship team only its own ship. */
const isFleet = () => S.fleet && S.ships.length > 1;
const sailsHere = () => (S.sailings || []).filter(x => isFleet() || (x.ship || "connect") === S.ship);
const fleetTabs = () => (LIVE() && S.ships.length > 1 ? `<div class="gp-chips fl-tabs" role="group" aria-label="What the numbers are about"><button class="gp-chip" data-c="fleet" data-v="0" aria-pressed="${!S.fleet}">This cruise</button><button class="gp-chip" data-c="fleet" data-v="1" aria-pressed="${S.fleet}">Whole fleet</button></div>` : "");
/* Many cruises as one: every answer counts the same, so a full cruise weighs more than a small one. */
const sumUp = l => { const t = k => l.reduce((s, x) => s + (x[k] || 0), 0), mean = (k, n) => (t(n) ? l.reduce((s, x) => s + (x[n] ? x[k] * x[n] : 0), 0) / t(n) : null);
  return {n:t("n"), avg:mean("avg", "n"), happy:t("happy"), low:t("low"), handled:t("handled"), rn:t("rn"), nps:t("rn") ? Math.round((t("promoters") - t("detractors")) / t("rn") * 100) : null, pn:t("pn"), pavg:mean("pavg", "pn"), devices:t("devices"), opens:t("opens"), cruises:l.filter(x => x.kind !== "unknown").length}; };
async function loadFleet(){ try { S.sailings = (await TC.api("GET", "sailings")).sailings; } catch(e){ if (e.status === 401) return signedOut(); S.sailings = []; toast("The numbers of the fleet could not be loaded."); } if (section === "feedback") renderMain(); }
function fleetHTML(){
  if (!S.sailings){ loadFleet(); return `<div class="rp">${fleetTabs()}<p class="cw-hint">Loading the fleet</p></div>`; }
  const all = S.sailings.filter(x => x.kind !== "unknown"), T = sumUp(all), by = S.ships.map(x => ({x, s:sumUp(all.filter(y => (y.ship || "connect") === x.id))})), busy = by.filter(o => o.s.cruises), pct = s => (s.n ? Math.round(s.happy / s.n * 100) + "%" : "n/a"), one = v => (v === null ? "n/a" : v.toFixed(1)), usage = all.some(x => x.devices !== undefined);
  const row = (name, s, cls) => `<tr class="${cls || ""}"><th>${name}<small>${s.cruises} ${s.cruises === 1 ? "cruise" : "cruises"}</small></th><td data-l="Ratings">${s.n}</td><td data-l="Average">${one(s.avg)}</td><td data-l="Satisfied">${pct(s)}</td><td data-l="Mid-cruise">${one(s.pavg)}</td><td data-l="Recommend">${s.nps === null ? "n/a" : signed(s.nps)}</td><td data-l="Open">${Math.max(0, s.low - s.handled)}</td>${usage ? `<td data-l="Devices">${s.devices}</td><td data-l="Opens">${s.opens}</td>` : ""}</tr>`;
  return `<div class="rp">${fleetTabs()}<div class="rp-top"><span class="caps">All ships, all cruises</span><span class="caps rp-asof" data-keep></span><div class="acts"><button class="cw-link" data-c="flcsv">Download spreadsheet</button><button class="cw-link" data-c="fbprint">Print</button></div></div>
    <h1>${T.n ? `Guests rate the fleet <em>${T.avg.toFixed(1)} of 5</em>` : `The whole <em>fleet</em>`}</h1>
    <p class="rp-lede">${T.n} ${T.n === 1 ? "rating" : "ratings"} from ${T.cruises} ${T.cruises === 1 ? "cruise" : "cruises"} on ${busy.length} ${busy.length === 1 ? "ship" : "ships"}.</p>
    <dl class="facts five"><div><dt class="caps">Satisfaction ${TIP(TIPS.sat)}</dt><dd>${pct(T)}<small>4 or 5 stars</small></dd></div>
      <div><dt class="caps">Average rating ${TIP(TIPS.avg)}</dt><dd>${one(T.avg)}<small>of 5</small></dd></div>
      <div><dt class="caps">Recommend score ${TIP(TIPS.nps)}</dt><dd>${T.nps === null ? "n/a" : signed(T.nps)}<small>${T.rn} ${T.rn === 1 ? "answer" : "answers"}</small></dd></div>
      <div><dt class="caps">Ratings received ${TIP(TIPS.n)}</dt><dd>${T.n}</dd></div>
      <div class="${T.low > T.handled ? "warn" : ""}"><dt class="caps">Open follow ups ${TIP(TIPS.open)}</dt><dd>${Math.max(0, T.low - T.handled)}<small>${T.handled} handled</small></dd></div></dl>
    <section><h2 class="h2">Ship by <em>ship</em></h2><table class="mx sail fleet ${usage ? "wide" : ""}"><thead><tr><th>Ship</th><th>Ratings</th><th>Average</th><th>Satisfied</th><th>Mid-cruise</th><th>Recommend</th><th>Open follow ups</th>${usage ? "<th>Devices</th><th>Opens</th>" : ""}</tr></thead><tbody>${by.map(o => row(o.s.cruises ? `<button class="cw-link" data-c="flship" data-v="${esc(o.x.id)}">${esc(o.x.name)}</button>` : esc(o.x.name), o.s)).join("")}${row("Whole fleet", T, "sum")}</tbody></table></section>
    ${compareHTML(S.sailings)}</div>`;
}
async function fleetSheet(b){
  if (b.disabled) return; const was = b.textContent; b.disabled = true; b.textContent = "Making the file";
  try {
    const all = S.sailings.filter(x => x.kind !== "unknown"), usage = all.some(x => x.devices !== undefined), r1 = v => (v === null || v === undefined ? "" : Math.round(v * 100) / 100), cols = [["Ship", 22], ["Cruise", 44], ["From", 14], ["To", 14], ["Guests", 9, 1], ["Ratings", 9, 1], ["Average", 9, 1], ["Satisfied %", 12, 1], ["Mid-cruise", 11, 1], ["Recommend", 12, 1], ["Low ratings", 12, 1], ["Handled", 10, 1], ...(usage ? [["Devices", 9, 1], ["Opens", 9, 1]] : [])];
    const line = (ship, name, a, z, g, s) => [ship, name, a, z, g ?? "", s.n, r1(s.avg), s.n ? Math.round(s.happy / s.n * 100) : "", r1(s.pavg), s.nps ?? "", s.low, s.handled, ...(usage ? [s.devices, s.opens] : [])];
    const rows = [...S.ships.flatMap(x => { const l = all.filter(y => (y.ship || "connect") === x.id); return l.length ? [...l.map(y => line(x.name, y.name || y.title || y.sid, y.a ? dayText(y.a) : "", y.a ? dayText(y.b) : "", y.guests, sumUp([y]))), line(x.name, "All cruises of this ship", "", "", "", sumUp(l))] : []; }), line("Whole fleet", "All cruises", "", "", "", sumUp(all))];
    const r = await fetch("/api/sheet", {method:"POST", credentials:"same-origin", cache:"no-store", headers:{"content-type":"application/json", "x-tc":"1"}, body:JSON.stringify({title:"Fleet KPI", sub:`All ships, all cruises   |   Made ${new Date().toLocaleString("en-US", {month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit"})}`, columns:cols.map(([name, width, num]) => ({name, width, num:!!num})), rows})});
    if (r.status === 401) return signedOut(); if (!r.ok) throw new Error("The file could not be made. Please try again."); saveFile(await r.blob(), "Transcend Fleet KPI.xlsx"); toast("Saved as Transcend Fleet KPI.xlsx");
  } catch(e){ toast(e.message || "Saving files is blocked in this view."); } finally { b.disabled = false; b.textContent = was; }
}
function compareHTML(all){
  const list = all.filter(x => x.kind !== "unknown" || x.n || x.rn || x.pn); if (!list.length) return "";
  const usage = list.some(x => x.devices !== undefined), nps = x => (x.rn ? Math.round((x.promoters - x.detractors) / x.rn * 100) : null), sat = x => (x.n ? Math.round(x.happy / x.n * 100) : null), avg = x => (x.n ? x.avg : null), mid = x => (x.pn ? x.pavg : null);
  const step = (v, pv, digits, unit) => (v === null || pv === null || pv === undefined || Math.abs(v - pv) < (digits ? .05 : .5) ? "" : `<small class="${v > pv ? "up" : "dn"}">${v > pv ? "up" : "down"} ${Math.abs(v - pv).toFixed(digits)}${unit}</small>`);
  const last = {};      /* the cruise before it, on the same ship */
  const rows = list.map(x => { const at = x.ship || "", p = last[at] || null, name = x.sid === SID() && !x.title ? P().title : x.name || x.title || x.sid, sub = x.name && x.title ? x.title + ", " : ""; if (x.n || x.rn || x.pn) last[at] = x;
    return `<tr class="${x.sid === SID() ? "cur" : ""}"><th>${x.sid === SID() || x.kind === "unknown" ? esc(name) : `<button class="cw-link" data-c="opencruise" data-sid="${esc(x.sid)}">${esc(name)}</button>`}<small>${isFleet() && x.ship ? esc(shipOf(x.ship)) + ", " : ""}${esc(sub)}${esc(x.a ? rangeText(x) : "")}${x.sid === S.live ? ", guests see it now" : ""}</small></th>
      <td data-l="Ratings">${x.n}${x.guests && x.n ? `<small>${(x.n / x.guests).toFixed(1)} per guest</small>` : ""}</td>
      <td data-l="Average">${x.n ? x.avg.toFixed(1) : "n/a"}${step(avg(x), p && avg(p), 1, "")}</td>
      <td data-l="Satisfied">${x.n ? sat(x) + "%" : "n/a"}${step(sat(x), p && sat(p), 0, " points")}</td>
      <td data-l="Mid-cruise">${x.pn ? x.pavg.toFixed(1) : "n/a"}${step(mid(x), p && mid(p), 1, "")}</td>
      <td data-l="Recommend">${x.rn ? signed(nps(x)) : "n/a"}${step(nps(x), p && nps(p), 0, " points")}</td>
      <td data-l="Low ratings">${x.low}${x.low ? `<small>${x.handled} handled</small>` : ""}</td>
      ${usage ? `<td data-l="Devices">${x.devices ?? 0}${x.guests && x.devices ? `<small>${((x.devices || 0) / x.guests).toFixed(1)} per guest</small>` : ""}</td><td data-l="Opens">${x.opens ?? 0}</td>` : ""}</tr>`; }).join("");
  return `<section><h2 class="h2">Cruise by <em>cruise</em></h2><table class="mx sail ${usage ? "wide" : ""}"><thead><tr><th>Cruise</th><th>Ratings</th><th>Average</th><th>Satisfied</th><th>Mid-cruise</th><th>Recommend</th><th>Low ratings</th>${usage ? "<th>Devices</th><th>Opens</th>" : ""}</tr></thead><tbody>${rows}</tbody></table>
    ${list.length < 2 ? `<p class="cw-hint">Every cruise adds a line here. The comparison starts with your second cruise.</p>` : `<p class="cw-hint">Up and down compare each cruise with the one before it${isFleet() ? " on the same ship" : ""}. A cruise counts from its start. Mid-cruise is the average answer to "Are you enjoying your journey?", from 1 to 5.</p>`}</section>`;
}
/* ---------- Official reports. The server makes the PDF, gives it a number and takes two fingerprints (SHA-256): one of the
   data and one of the file. Both go into the register. A file that was changed afterwards no longer matches. ---------- */
async function loadReports(){
  const sid = SID();
  try { const r = await TC.api("GET", "reports?sid=" + encodeURIComponent(sid)); if (SID() !== sid) return; S.reports = r.reports; } catch(e){ if (e.status === 401) return signedOut(); S.reports = S.reports || []; }
  if (section === "feedback" || section === "insights") renderMain();
}
function reportsHTML(kind){
  if (!LIVE()) return ""; const c = cruiseOf(S.cur); if (!c || c.kind === "draft") return "";
  if (!S.reports){ loadReports(); }
  const list = (S.reports || []).filter(r => r.kind === kind), what = kind === "insights" ? "guest insights" : "guest feedback";
  return `<section class="rp-official"><h2 class="h2">Official <em>report</em></h2>
    <p class="body">A PDF of the ${what} of this cruise, for the record. Every report gets a number and a fingerprint (SHA-256) and is entered in the register. If a single character of the file is changed later, the check says so.</p>
    <div class="acts"><button class="cw-btn" data-c="repmake" data-kind="${kind}">Make the official report</button><button class="cw-btn out" data-c="repcheck">Check a report</button><input type="file" id="repFile" accept="application/pdf,.pdf" hidden></div>
    ${!S.reports ? `<p class="cw-hint">Loading the register</p>` : list.length ? `<table class="mx reg"><thead><tr><th>Report</th><th>Issued</th><th>By</th><th>Fingerprint of the file</th><th><span class="vh">Download</span></th></tr></thead><tbody>${list.map(r => `<tr>
      <th>${esc(r.number)}</th><td data-l="Issued">${esc(dayClock(r.at))}</td><td data-l="By">${esc(r.by)}</td><td data-l="Fingerprint" class="fp" title="${esc(r.fileHash)}">${esc(r.fileHash.slice(0, 16))}</td>
      <td class="r"><button class="cw-link" data-c="repget" data-id="${esc(r.id)}" data-name="${esc(r.number)}" data-kind="${esc(r.kind)}">Download</button></td></tr>`).join("")}</tbody></table>` : `<p class="cw-hint">No official report of this kind for this cruise yet.</p>`}</section>`;
}
const repName = (number, kind) => `${number} ${kind === "insights" ? "Guest insights" : "Guest feedback"} report.pdf`;
async function repFile(id, number, kind){
  const r = await fetch("/api/reports/" + encodeURIComponent(id) + "/file", {credentials:"same-origin", cache:"no-store", headers:{"x-tc":"1"}});
  if (r.status === 401){ signedOut(); return; } if (!r.ok) throw new Error("The report could not be downloaded. Please try again.");
  const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = repName(number, kind); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}
async function repMake(b){
  if (b.disabled) return; const kind = b.dataset.kind === "insights" ? "insights" : "feedback", was = b.textContent; b.disabled = true; b.textContent = "Making the report";
  try { const r = await TC.api("POST", "reports", {sid:SID(), kind}); S.reports = [r.report, ...(S.reports || [])]; renderMain(); await repFile(r.report.id, r.report.number, kind); toast(`Report ${r.report.number} is in the register and on its way to your downloads.`); }
  catch(e){ if (e.status === 401) return signedOut(); toast(e.message); }
  if (b.isConnected){ b.disabled = false; b.textContent = was; }
}
/* Is this PDF a report that was issued here, unchanged? Its fingerprint is taken in the browser and looked up in the register. The file itself is not sent anywhere. */
async function repCheck(file){
  try {
    const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map(x => x.toString(16).padStart(2, "0")).join("");
    const r = await TC.api("POST", "reports/check", {hash:hex}), m = r.match;
    TC.sheet("Check a report", m ? `<div><h2 id="dlgTitle">This report is <em>genuine</em></h2><p class="lede">The file is exactly the one that was issued. Nothing in it was changed.</p></div>
        <dl class="kv"><div><dt class="caps">Report</dt><dd>${esc(m.number)}</dd></div><div><dt class="caps">Kind</dt><dd>${m.kind === "insights" ? "Guest insights" : "Guest feedback"}</dd></div><div><dt class="caps">Cruise</dt><dd>${esc(m.cruise)}</dd></div><div><dt class="caps">Issued</dt><dd>${esc(dayClock(m.at))} by ${esc(m.by)}</dd></div></dl>
        <p class="cw-fp"><span class="caps">Fingerprint of the file (SHA-256)</span>${esc(hex.slice(0, 32))}<br>${esc(hex.slice(32))}</p><button class="btn out" data-act="close">Close</button>`
      : `<div><h2 id="dlgTitle">Not in the <em>register</em></h2><p class="lede">No report with this fingerprint was issued here. Either the file was changed after it was made, or it is not one of our official reports.</p></div>
        <p class="cw-fp"><span class="caps">Fingerprint of this file (SHA-256)</span>${esc(hex.slice(0, 32))}<br>${esc(hex.slice(32))}</p><button class="btn out" data-act="close">Close</button>`);
  } catch(e){ if (e.status === 401) return signedOut(); toast(e.message || "The file could not be read."); }
}
function fbCsv(){
  const d = fbData(), all = d.all || [], /* Guests write the comments. A comment that starts like a spreadsheet formula (= + - @) gets a leading apostrophe, so Excel shows it as text and never runs it. */
    cell = v => { let s = String(v ?? "").replace(/[\r\n\t]+/g, " "); if (typeof v !== "number" && /^\s*[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  return ["Day,Port,Question,Score,Department,Comment,When,Handled by,Handled note,Guest,Stateroom", ...all.map(f => [f.day, f.port, f.kind === "recommend" ? "Recommend 0 to 10" : f.kind === "pulse" ? "Enjoying the cruise 1 to 5" : f.set ? "End of cruise survey 1 to 5" : "Stars 1 to 5", f.rating, f.topic, f.text, when(f.ts), f.handledBy, f.handledNote, f.guest, f.room].map(cell).join(","))].join("\r\n");
}

/* The same list as a real Excel file in the Transcend look: logo, title, a header that stays in view, filters on every column.
   The server makes the file (server/sheet.mjs). The preview has no server, so there it stays a plain list. */
const saveFile = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); };
async function fbSheet(b){
  if (!LIVE()){ try { saveFile(new Blob(["\ufeff" + fbCsv()], {type:"text/csv"}), "transcend-guest-feedback.csv"); toast("Saved as transcend-guest-feedback.csv."); } catch(e){ toast("Saving files is blocked in this view."); } return; }
  if (b.disabled) return; const was = b.textContent; b.disabled = true; b.textContent = "Making the file";
  try {
    const all = fbData().all || [], c = cruiseOf(S.cur) || {}, full = ts => ts ? new Date(ts).toLocaleString("en-US", {month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit"}) : "";
    const columns = [["Day", 7, 1], ["Port", 16], ["Question", 26], ["Score", 8, 1], ["Department", 22], ["Comment", 60, 0, 1], ["When", 23], ["Handled by", 16], ["Handled note", 34, 0, 1], ["Guest", 22], ["Stateroom", 13]].map(([name, width, num, wrap]) => ({name, width, num:!!num, wrap:!!wrap}));
    const rows = all.map(f => [f.day ?? "", f.port, f.kind === "recommend" ? "Recommend, 0 to 10" : f.kind === "pulse" ? "Enjoying the cruise, 1 to 5" : f.set ? "End of cruise survey, 1 to 5" : "Stars, 1 to 5", +f.rating, f.topic, f.text, full(f.ts), f.handledBy, f.handledNote, f.guest, f.room]);
    const sub = [cruiseLabel(c), c.a ? rangeText(c) : "", fbDay === "all" ? "All days" : "Day " + fbDay, rows.length + (rows.length === 1 ? " line" : " lines"), "Made " + full(Date.now())].filter(Boolean).join("   |   ");
    const r = await fetch("/api/sheet", {method:"POST", credentials:"same-origin", cache:"no-store", headers:{"content-type":"application/json", "x-tc":"1"}, body:JSON.stringify({title:"Guest feedback", sub, columns, rows})});
    if (r.status === 401) return signedOut();
    if (r.status >= 500){ saveFile(new Blob(["\ufeff" + fbCsv()], {type:"text/csv"}), "transcend-guest-feedback.csv"); toast("The Excel file could not be made, so the plain list was saved instead."); return; }      /* never leave the team without their list */
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).error) || "The file could not be made. Please try again.");
    const name = "Transcend Guest Feedback - " + cruiseLabel(c).replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) + ".xlsx";
    saveFile(await r.blob(), name); toast("Saved as " + name);
  } catch(e){ toast(e.message || "Saving files is blocked in this view."); }
  finally { b.disabled = false; b.textContent = was; }
}

/* ---------- assistant ----------
   It works in steps (the rules and the list of tools are in server/assist.mjs). The server says what to do next, this page
   does it on the open draft and reports back what happened, until the work is finished. Every change to the draft goes
   through the same cleaning as a change by hand, shows at once, and can be undone in one click. What cannot be undone is only
   prepared here: a card with a button that the person has to press. */
const NO_AI = () => LIVE() ? "The assistant is not switched on for this site. Ask the admin to add the AI connection." : "The assistant works on the live site only.";
const shrink = blob => new Promise(async ok => { try { const bm = await createImageBitmap(blob), k = Math.min(1, 1400 / Math.max(bm.width, bm.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k)); c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
  c.toBlob(b => { if (!b) return ok(null); const fr = new FileReader(); fr.onload = () => ok({type:"image/jpeg", data:String(fr.result).split(",")[1] || ""}); fr.onerror = () => ok(null); fr.readAsDataURL(b); }, "image/jpeg", .82); } catch(e){ ok(null); } });
/* One step. A slow line is tried once more, because nothing has been done yet when the answer does not arrive. */
async function aiStep(messages, quick, signal){
  for (let k = 0; ; k++){
    let r, b = null;
    try { r = await fetch("/api/assist", {method:"POST", credentials:"same-origin", cache:"no-store", signal, headers:{"content-type":"application/json", "x-tc":"1"}, body:JSON.stringify({v:2, messages, venues:VENUES, quick, ship:S.ship})}); b = await r.json(); }
    catch(e){ if (signal.aborted || (e && e.name === "AbortError")) throw {code:"cancelled"}; if (k < 1 && !(r && r.status >= 400 && r.status < 500)){ await new Promise(ok => setTimeout(ok, 1500)); continue; } throw {code:"net"}; }
    if (r.status === 401){ signedOut(); throw {code:"cancelled"}; }
    if (!r.ok || b.error) throw {code: r.status === 503 ? "none" : "server", msg:b.error};
    return b;
  }
}

/* ---------- what the assistant knows before it starts ---------- */
const cut = (v, n) => { v = String(v ?? ""); return v.length > n ? v.slice(0, n) + " [...]" : v; };
const evView = e => ({id:e.id, start:e.t, ...(e.e ? {end:e.e} : {}), title:e.title, ...(e.venue ? {venue:e.venue} : {}), type:e.cat, ...(e.note ? {note:e.note} : {})});
const byTime = l => [...l].sort((a, b) => (normTime(a.t) || "") < (normTime(b.t) || "") ? -1 : 1);
function dayView(i, city){
  const d = draft.days[i], own = ownCity(d), o = {day:i+1, ...(draft.start ? {date:isoOf(TC.dateFor(draft, i)), weekday:dateStr(i, {weekday:"long"})} : {}), port:d.port || ""};
  for (const [k, v] of [["country", d.country], ["arrive", d.arrive], ["all_aboard", d.aboard], ["depart", d.depart], ["note", d.note], ["signed_by", d.by], ["photo", d.img === "none" ? "brand_image" : d.img]]) if (v) o[k] = v;
  if (d.shipAddr || d.shipLink) o.ship = {place:d.shipAddr || "", ...(d.shipLink ? {map_link:d.shipLink} : {}), point_found:!!d.shipAt, ...(d.dockNote ? {notice:d.dockNote, ...(d.dockUntil ? {notice_until:d.dockUntil} : {})} : {})};
  o.city_page = own ? (city ? {lead:own.lead || "", know:own.know || [], see:(own.see || []).map(x => ({name:x[0], about:x[1] || ""})), photos:(own.photos || []).length} : "own page, " + (own.photos || []).length + " photos") : "built-in or none";
  o.events = byTime(d.events).map(evView); return o;
}
function aiContext(){
  const sh = TC.ship(), now = new Date(sh.y, sh.mo-1, sh.d, sh.h, sh.mi), today = dayNow(draft), c = cruiseOf(S.cur) || {}, fb = (S.fb || []).filter(f => f.kind !== "recommend"), st = stats(fb.filter(f => f.kind !== "pulse" && f.kind !== "survey")), pending = fresh() ? ["This cruise has never been published"] : changes(P(), draft);
  return [`SHIP TIME NOW: ${now.toLocaleDateString("en-US", {weekday:"long", year:"numeric", month:"long", day:"numeric"})}, ${fmt(z2(sh.h) + ":" + z2(sh.mi))}.`,
    `PERSON: ${who() || "a team member"}. Looking at the ${TABS[section] || section} page${section === "program" ? `, day ${dsel+1}` : ` (day ${dsel+1} is open in the editor)`}.`,
    `OPEN CRUISE: ${cruiseLabel(c)} (sid ${S.cur}), ${rangeText(c)}. ${S.cur === S.live ? "Guests see this cruise now." : c.state === "ended" ? "It is over." : "Guests do not see it now."} ${today >= 0 ? `Today is day ${today+1} of ${draft.days.length}.` : "Today is not a day of this cruise."}`,
    `NOT PUBLISHED YET: ${pending.length ? cut(pending.slice(0, 12).join("; "), 900) + (pending.length > 12 ? `; and ${pending.length - 12} more` : "") : "nothing, guests see exactly this program"}.`,
    S.cruises.length > 1 ? `ALL CRUISES:\n${S.cruises.map(x => `- sid ${x.sid}: ${cruiseLabel(x)}, ${rangeText(x)}, ${x.kind === "draft" ? "draft, not published" : x.sid === S.live ? "guests see it now" : x.state}`).join("\n")}` : "",
    `FEEDBACK SO FAR: ${st.n ? `${st.n} star ratings, average ${st.avg.toFixed(1)} of 5` : "no star ratings yet"}, ${S.open || 0} low ratings waiting for follow up.`,
    `DRAFT PROGRAM (JSON): ${JSON.stringify({title:draft.title || "", internal_name:draft.name || "", first_day:draft.start || "", starts_at:draft.from || "", ends_at:draft.until || "", guests:draft.guests ?? null, open_before_start:draft.early === true, mid_cruise_question_day:TC.pulseDay(draft), days:draft.days.map((_, i) => dayView(i))})}`].filter(Boolean).join("\n\n");
}

/* ---------- files the team attached: they stay at hand for the whole conversation ---------- */
let docs = [], aiImgs = [];      /* docs: {name, parts:[{name, text}], file}. aiImgs: the pictures, ready to send */
const GUEST_TAB = /manif|rooming|guest\s*list|pax|passenger|profile|passport/i, INLINE = 24000;
const docOf = name => { const n = String(name || "").toLowerCase().trim(); return docs.find(d => d.name.toLowerCase() === n) || docs.find(d => d.name.toLowerCase().includes(n) || (n && n.includes(d.name.toLowerCase()))) || (docs.length === 1 ? docs[0] : null); };
function docText(d){
  const size = d.parts.reduce((a, p) => a + p.text.length, 0), shut = d.shut && d.shut.length ? `\nNot opened, because guests are on it: ${d.shut.join(", ")}. A guest list comes in with import_guest_list.` : "";
  if (size <= INLINE) return `--- File: ${d.name} ---\n` + d.parts.map(p => (p.name ? `# ${p.name}\n` : "") + p.text).join("\n") + shut;
  return `--- File: ${d.name} (too long to show, use read_file) ---\nParts:\n` + d.parts.map(p => `- ${p.name || "whole file"}: ${p.text.length} characters, starts with: ${cut(p.text.replace(/\s+/g, " ").trim(), 140)}`).join("\n") + shut;
}
async function takeFiles(list, notes){
  for (const f of list){
    const out = {texts:[], images:[], notes:[], max:900000, pages:80, scans:5, guestTabs:GUEST_TAB, shut:[]}; await readFile(f, out); notes.push(...out.notes);
    const name = f.name || "Pasted image", pics = (await Promise.all(out.images.slice(0, 5).map(shrink))).filter(x => x && x.data);
    if (pics.length) aiImgs = [...aiImgs, ...pics].slice(-5);
    const raw = out.texts.join("\n").replace(/^--- File: .*? ---\n?/, ""), parts = [];
    if (raw.trim() && !out.images.length){ const bits = raw.split(/\n(?=# (?:Sheet: |Page )[^\n]*\n)/); for (const b of bits){ const m = /^# ((?:Sheet: |Page )[^\n]*)\n/.exec(b.replace(/^\n+/, "")), t = m ? b.replace(/^\n+/, "").slice(m[0].length) : b; if (t.trim()) parts.push({name:m ? m[1].replace(/^Sheet: /, "") : "", text:t}); } }
    if (parts.length || pics.length || out.shut.length) docs = [...docs.filter(d => d.name !== name), {name, parts, shut:out.shut, file:f, pics:pics.length}].slice(-8);
  }
}

/* ---------- the tools ---------- */
/* Times the way people and files write them: 19:30, 7:30 PM, 7 pm, 0730. */
function anyTime(v){ const x = String(v ?? "").trim().toLowerCase().replace(/\./g, ":").replace(/\s+/g, ""); let m = /^(\d{1,2})(?::?(\d{2}))?(am|pm|a:m:?|p:m:?)$/.exec(x);
  if (m){ let h = +m[1] % 12; if (m[3][0] === "p") h += 12; return +m[1] >= 1 && +m[1] <= 12 ? normTime(h + ":" + (m[2] || "00")) : ""; }
  m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(x); if (m) return normTime(m[1] + ":" + m[2]); m = /^(\d{2})(\d{2})$/.exec(x); return m ? normTime(m[1] + ":" + m[2]) : ""; }
let run = null;      /* the work that is going on: {sid, snap, done, cards, say, warned} */
const bad = t => { throw {tool:t}; };
const dayOk = n => Number.isInteger(n) && n >= 1 && n <= draft.days.length;
const needDay = n => dayOk(n) ? draft.days[n-1] : bad(`There is no day ${n}. This cruise has ${draft.days.length} ${draft.days.length === 1 ? "day" : "days"}.`);
const note = t => run.done.push(t);
/* Before the first change the draft is remembered once, so one Undo takes back everything this answer did. */
function edit(fn){ if (run.sid !== S.cur) bad("The person opened another cruise while you were working. Stop, and say what is done and what is not."); if (run.snap === null) run.snap = JSON.stringify(draft); const r = fn(); run.edited = true; section = "program"; changed(true); return r; }
/* Two events in one venue at the same time. Only said, never corrected. */
function clashes(i){ const l = byTime(draft.days[i].events).filter(e => normTime(e.t) && e.e && e.venue), out = [], end = e => mins(e.e) <= mins(e.t) ? mins(e.e) + 1440 : mins(e.e);
  l.forEach((a, k) => { for (const b of l.slice(k + 1)) if (a.venue === b.venue && mins(b.t) < end(a)) out.push(`Day ${i+1}: "${a.title}" (${fmt(a.t)} to ${fmt(a.e)}) and "${b.title}" (${fmt(b.t)}) are both in ${a.venue}.`); }); return out; }
const warnings = only => [...checks(draft).filter(w => !only || (w.d !== undefined && only.includes(w.d + 1))).map(w => w.t), ...draft.days.flatMap((d, i) => !only || only.includes(i + 1) ? [...clashes(i), ...(d.aboard && d.depart && mins(d.aboard) > mins(d.depart) && mins(d.depart) > 240 ? [`Day ${i+1}: all aboard is after departure.`] : [])] : [])];
/* After a change: the days as they are now, and what stands out on them, so the assistant sees its own work. */
function after(days, extra){ const l = [...new Set(days)].filter(dayOk).sort((a, b) => a - b), w = warnings(l).filter(x => !run.warned.has(x)); w.forEach(x => run.warned.add(x));
  return {...extra, days_now:l.length <= 4 ? l.map(n => dayView(n-1)) : l.map(n => ({day:n, events:draft.days[n-1].events.length})), ...(w.length ? {worth_a_look:w.slice(0, 14)} : {})}; }
function setEvent(e, set){
  const ch = [];
  if ("start" in set && set.start){ const t = anyTime(set.start); if (!t) bad(`"${set.start}" is not a time.`); if (t !== e.t){ e.t = t; ch.push("start " + fmt(t)); } }
  if ("end" in set){ const t = anyTime(set.end); if (set.end && !t) bad(`"${set.end}" is not a time.`); if (t !== (e.e || "")){ e.e = t; ch.push(t ? "end " + fmt(t) : "no end time"); } }
  if (str(set.title) && str(set.title, 120) !== e.title){ ch.push(`title, was ${e.title}`); e.title = str(set.title, 120); }
  if ("venue" in set && str(set.venue, 80) !== (e.venue || "")){ e.venue = str(set.venue, 80); ch.push(e.venue ? "venue " + e.venue : "no venue"); }
  if (set.type && CATS[set.type] && set.type !== e.cat){ e.cat = set.type; ch.push("type " + CATS[set.type]); }
  if ("note" in set && str(set.note, 300) !== (e.note || "")){ e.note = str(set.note, 300); ch.push(e.note ? "note" : "no note"); }
  return ch;
}
const newEvent = o => { const t = anyTime(o && o.start); return t && str(o.title) ? {id:uid(), t, e:anyTime(o.end), title:str(o.title, 120), venue:str(o.venue, 80), cat:CATS[o.type] ? o.type : "ship", note:str(o.note, 300)} : null; };
const copyDay = d => ({...clone(d), events:d.events.map(e => ({...clone(e), id:uid()}))});
const card = c => { run.cards.push({...c, sid:S.cur, state:""}); return {prepared:true, done:false, info:"The person sees a card with a button. Nothing has happened until they press it."}; };
const loaded = async () => { if (!S.fb) await loadFeedback(); return S.fb || []; };
const guestsNow = async () => { const c = cruiseOf(S.cur); if (!c || c.kind !== "published") bad("This cruise is not published yet, so it has no guest list."); await loadGuests(true); for (let i = 0; i < 40 && GL.loading; i++) await new Promise(r => setTimeout(r, 150)); if (GL.sid !== S.cur || !GL.saved) bad("The guest list could not be loaded."); return GL.saved; };

const DO = {
  get_program: a => ({title:draft.title, first_day:draft.start || "", days:(a.days && a.days.length ? a.days.filter(dayOk) : draft.days.map((_, i) => i + 1)).map(n => dayView(n-1, a.city_pages === true))}),
  check_program: () => { const b = validate(), ch = fresh() ? ["New cruise, never published"] : changes(P(), draft); return {blocks_publishing:b || "nothing", worth_a_look:warnings().slice(0, 40), different_from_what_guests_see:ch.slice(0, 80), changes:ch.length}; },
  async get_feedback(a){
    const all = await loaded(), star = all.filter(f => !["recommend", "pulse", "survey"].includes(f.kind)), q = String(a.search || "").toLowerCase();
    const st = stats(star), hit = all.filter(f => f.kind !== "recommend" && (!a.day || +f.day === a.day) && (!a.topic || String(f.topic).toLowerCase() === String(a.topic).toLowerCase()) && (!a.max_rating || +f.rating <= a.max_rating) && (!a.open_only || (+f.rating <= 2 && !f.handledAt)) && (!a.with_comment || f.text) && (!q || String(f.text || "").toLowerCase().includes(q)));
    const avg = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, `${(v.s / v.n).toFixed(1)} from ${v.n}`])), pl = all.filter(f => f.kind === "pulse"), sv = all.filter(f => f.kind === "survey");
    return {star_ratings:st.n, average:st.n ? +st.avg.toFixed(2) : null, satisfied_percent:st.n ? Math.round(st.happy * 100) : null, recommend_score:npsOf(all.filter(f => f.kind === "recommend")), by_topic:avg(stats(star.filter(f => !f.set)).byTopic), by_day:avg(st.byDay),
      mid_cruise_question:pl.length ? {answers:pl.length, average:+(pl.reduce((s, f) => s + +f.rating, 0) / pl.length).toFixed(2)} : "no answers", survey_areas:sv.length ? avg(stats(sv).byTopic) : "no answers", matching:hit.length,
      ratings:hit.slice(0, 80).map(f => ({id:f.id, rating:+f.rating, of:5, kind:f.kind === "pulse" ? "mid-cruise question" : f.set ? "survey" : "quick feedback", topic:f.topic, day:f.day, ...(f.text ? {comment:cut(f.text, 700)} : {}), ...(f.guest ? {guest:whoTxt(f)} : {}), ...(+f.rating <= 2 ? {handled:f.handledAt ? `by ${f.handledBy}${f.handledNote ? ": " + f.handledNote : ""}` : "no"} : {})}))}; },
  async compare_cruises(){ if (!S.sailings) await loadFeedback(); return {cruises:sailsHere().map(x => ({sid:x.sid, cruise:sailName(x), internal_name:x.name || "", dates:x.a ? rangeText(x) : "", guests:x.guests, ratings:x.n, average:x.n ? +x.avg.toFixed(2) : null, satisfied_percent:x.n ? Math.round(x.happy / x.n * 100) : null, mid_cruise_average:x.pn ? +x.pavg.toFixed(2) : null, recommend_score:x.rn ? Math.round((x.promoters - x.detractors) / x.rn * 100) : null, low_ratings:x.low, low_handled:x.handled, ...(x.devices !== undefined ? {devices:x.devices, opens:x.opens} : {})}))}; },
  async get_insights(){ await loadInsights(); return S.ins || {}; },
  async get_guests(a){
    const r = await guestsNow(); if (!r.list) return {guests:0, info:"No guest list yet. The cruise opens for everyone who has the link."}; const d = r.done || {}, has = (g, k) => !!(d[g.id] && d[g.id][k]), q = String(a.search || "").toLowerCase().trim();
    const l = [...r.list].sort(roomSort).filter(g => (!q || g.name.toLowerCase().includes(q) || (g.alt || "").toLowerCase().includes(q) || roomNums(g.room).split(" + ").includes(q)) && (!a.only || a.only === "everyone" || (a.only === "signed_in") === has(g, "in")));
    return {guests:r.list.length, signed_in:r.list.filter(g => has(g, "in")).length, matching:l.length, list:l.slice(0, 300).map(g => ({id:g.id, name:g.name, room:g.room, ...(g.alt ? {also_answers_to:g.alt} : {}), signed_in:has(g, "in"), mid_cruise:has(g, "mid"), survey:has(g, "end")}))}; },
  async get_team(){ await loadUsers(); return {people:(S.users || []).map(u => ({id:u.id, name:u.name, email:u.email, level:u.role, ship:u.role === "ship" ? shipOf(crewOf(u)) : "whole fleet", status:!u.active ? "access removed" : u.mustChange ? "has a code, not signed in yet" : "active", last_sign_in:u.lastLogin ? dayClock(u.lastLogin) : ""}))}; },
  read_file(a){ const d = docOf(a.file); if (!d) bad(docs.length ? `No file of that name. Attached: ${docs.map(x => x.name).join(", ")}.` : "No file is attached in this conversation."); if (!d.parts.length) return {info:d.pics ? "This file is a picture. You see it in the message." : "Nothing in this file can be read here."};
    const n = String(a.part || "").toLowerCase().trim(), p = !n ? d.parts[0] : d.parts.find(x => x.name.toLowerCase() === n) || d.parts.find(x => x.name.toLowerCase().includes(n)); if (!p) bad(`No part "${a.part}". Parts: ${d.parts.map(x => x.name).join(", ")}.`);
    const from = Math.max(0, a.from | 0), t = p.text.slice(from, from + 30000); return {file:d.name, part:p.name, text:t, ...(from + 30000 < p.text.length ? {more:`Goes on. Read again with from ${from + 30000}. The part has ${p.text.length} characters.`} : {})}; },
  search_files(a){ const q = String(a.text || "").toLowerCase().trim(), out = []; if (!q) bad("Say what to look for."); for (const d of docs) for (const p of d.parts){ const lines = p.text.split("\n"); lines.forEach((l, i) => { if (out.length < 40 && l.toLowerCase().includes(q)) out.push({file:d.name, part:p.name, lines:cut(lines.slice(Math.max(0, i - 1), i + 2).join("\n"), 600)}); }); } return {found:out.length, places:out}; },

  add_events: a => edit(() => { const out = [], left = [], days = [];
    for (const o of a.events || []) for (const n of o.days || []){ if (!dayOk(n)){ left.push(`${o.title}: there is no day ${n}`); continue; } const e = newEvent(o); if (!e){ left.push(`${o.title || "an event"}: no start time`); continue; } draft.days[n-1].events.push(e); days.push(n); out.push(e.id); note(`Day ${n}: added ${e.title} at ${fmt(e.t)}`); }
    if (days.length) dsel = days[0] - 1; return after(days, {added:out.length, ...(left.length ? {not_added:left} : {})}); }),
  update_events: a => edit(() => { const days = [], miss = []; let n = 0;
    for (const o of a.events || []){ const [d, k, di] = findEv(String(o.id)); if (!d){ miss.push(String(o.id)); continue; } const e = d.events[k], was = e.title, ch = setEvent(e, o); let at = di + 1;
      for (const to of o.copy_to_days || []) if (dayOk(to)){ draft.days[to-1].events.push({...clone(e), id:uid()}); days.push(to); note(`Day ${to}: added ${e.title} at ${fmt(e.t)}`); n++; }
      if (dayOk(o.move_to_day) && o.move_to_day !== at){ d.events.splice(k, 1); draft.days[o.move_to_day-1].events.push(e); days.push(at); ch.push(`moved from day ${at}`); at = o.move_to_day; }
      days.push(at); if (ch.length){ n++; note(`Day ${at}, ${was}: ${ch.join(", ")}`); } }
    if (days.length) dsel = days[days.length-1] - 1; return after(days, {changed:n, ...(miss.length ? {ids_not_found:miss} : {})}); }),
  delete_events: a => edit(() => { const days = [], miss = []; for (const id of a.ids || []){ const [d, k, di] = findEv(String(id)); if (!d){ miss.push(id); continue; } const e = d.events.splice(k, 1)[0]; days.push(di + 1); note(`Day ${di+1}: removed ${e.title}${e.t ? " at " + fmt(e.t) : ""}`); } if (days.length) dsel = days[0] - 1; return after(days, {removed:days.length, ...(miss.length ? {ids_not_found:miss} : {})}); }),
  change_matching_events(a){
    const from = anyTime(a.starts_from), to = anyTime(a.starts_before), tt = String(a.title_contains || "").toLowerCase(), vv = plainName(a.venue_is); if (!tt && !vv && !a.type_is && !from && !to && !(a.days && a.days.length)) bad("Give at least one filter.");
    const hit = []; draft.days.forEach((d, i) => { if (a.days && a.days.length && !a.days.includes(i + 1)) return; for (const e of byTime(d.events)) if ((!tt || e.title.toLowerCase().includes(tt)) && (!vv || plainName(e.venue) === vv) && (!a.type_is || e.cat === a.type_is) && (!from || (e.t && e.t >= from)) && (!to || (e.t && e.t < to))) hit.push([i, e]); });
    const view = () => hit.slice(0, 80).map(([i, e]) => ({day:i + 1, ...evView(e)})); if (a.preview || !hit.length) return {matching:hit.length, events:view()};
    const sh = a.shift_minutes | 0; if (!a.remove && !a.set && !a.replace_in_title && !sh) bad("Say what to change.");
    if (sh) for (const [i, e] of hit){ const m = e.t ? mins(e.t) + sh : 0; if (m < 0 || m >= 1440) bad(`${e.title} on day ${i+1} would move to another day. Nothing was changed.`); }
    return edit(() => { for (const [i, e] of hit){
        if (a.remove){ const d = draft.days[i]; d.events = d.events.filter(x => x !== e); note(`Day ${i+1}: removed ${e.title}${e.t ? " at " + fmt(e.t) : ""}`); continue; }
        const was = e.title, mv = t => { const m = (mins(t) + sh + 1440) % 1440; return z2(Math.floor(m / 60)) + ":" + z2(m % 60); }, ch = a.set ? setEvent(e, a.set) : [];
        if (sh && e.t){ e.t = mv(e.t); if (e.e) e.e = mv(e.e); ch.push(`now ${fmt(e.t)}${e.e ? " to " + fmt(e.e) : ""}`); }
        if (a.replace_in_title && a.replace_in_title.find){ const nt = str(e.title.split(a.replace_in_title.find).join(a.replace_in_title.with || ""), 120); if (nt && nt !== e.title){ e.title = nt; ch.push("title " + nt); } }
        if (ch.length) note(`Day ${i+1}, ${was}: ${ch.join(", ")}`); }
      return after(hit.map(h => h[0] + 1), {matching:hit.length, ...(a.remove ? {} : {events_now:view()})}); }); },
  write_day: a => { const d = needDay(a.day); if (!Array.isArray(a.events)) bad("Give the events of the day."); return edit(() => { const old = [...d.events], left = [], list = []; let same = 0, add = 0, ch = 0;
    for (const o of a.events){ const e = newEvent(o); if (!e){ left.push(`${o && o.title || "an event"}: no start time`); continue; } const t = e.title.toLowerCase(), fits = old.filter(x => x.title.toLowerCase() === t), k = fits.length ? old.indexOf(fits.find(x => x.t === e.t) || fits[0]) : -1;
      if (k >= 0){ const x = old.splice(k, 1)[0]; e.id = x.id; if (JSON.stringify(evView(x)) === JSON.stringify(evView(e))) same++; else { ch++; note(`Day ${a.day}, ${e.title}: ${setEvent(clone(x), {start:e.t, end:e.e, title:e.title, venue:e.venue, type:e.cat, note:e.note}).join(", ") || "changed"}`); } } else { add++; note(`Day ${a.day}: added ${e.title} at ${fmt(e.t)}`); } list.push(e); }
    for (const x of old) note(`Day ${a.day}: removed ${x.title}${x.t ? " at " + fmt(x.t) : ""}`);
    d.events = list; dsel = a.day - 1; return after([a.day], {unchanged:same, changed:ch, added:add, removed:old.map(x => x.title), ...(left.length ? {not_added:left} : {})}); }); },
  set_days: a => edit(() => { const days = [];
    for (const o of a.days || []){ const d = needDay(o.day), ch = [], L = `Day ${o.day}${d.port ? ", " + d.port : ""}`;
      for (const [k, f, max, w] of [["port", "port", 60, "port"], ["country", "country", 60, "country"], ["note", "note", 400, "day note"], ["signed_by", "by", 60, "signed by"]]) if (k in o && str(o[k], max) !== (d[f] || "")){ d[f] = str(o[k], max); ch.push(k === "note" ? (d[f] ? "new day note" : "no day note") : `${w} ${d[f] || "empty"}`); if (k === "port") d.img = ""; }
      for (const [k, f, w] of [["arrive", "arrive", "arrival"], ["all_aboard", "aboard", "all aboard"], ["depart", "depart", "departure"]]) if (k in o){ const t = anyTime(o[k]); if (o[k] && !t) bad(`"${o[k]}" is not a time.`); if (t !== (d[f] || "")){ d[f] = t; ch.push(`${w} ${t ? fmt(t) : "empty"}`); } }
      if (o.photo){ const v = o.photo === "automatic" ? "" : o.photo === "brand_image" ? "none" : IMGS.includes(o.photo) ? o.photo : d.img; if (v !== (d.img || "")){ d.img = v; ch.push("photo"); } }
      if (ch.length) note(`${L}: ${ch.join(", ")}`); days.push(o.day); }
    if (days.length) dsel = days[0] - 1; return after(days, {}); }),
  change_day_list: a => edit(() => { const n = draft.days.length, list = () => ({days_now:draft.days.map((d, i) => `${i+1}: ${d.port || "no port"}, ${d.events.length} events`)});
    if (a.action === "add"){ if (n >= 40) bad("A cruise has 40 days at most."); const at = Math.max(0, Math.min(n, a.day | 0)); draft.days.splice(at, 0, {...blankDay(), port:str(a.port, 60), country:str(a.country, 60)}); dsel = at; note(`Added day ${at+1}${a.port ? ": " + str(a.port, 60) : ""}`); return list(); }
    const d = needDay(a.day), to = Math.max(1, Math.min(n + (a.action === "copy" ? 1 : 0), a.to || n + 1));
    if (a.action === "remove"){ if (n < 2) bad("A cruise needs at least one day."); draft.days.splice(a.day - 1, 1); dsel = Math.max(0, Math.min(dsel, n - 2)); note(`Removed day ${a.day}: ${d.port || "no port"}, ${d.events.length} events`); }
    else if (a.action === "move"){ draft.days.splice(a.day - 1, 1); draft.days.splice(to - 1, 0, d); dsel = to - 1; note(`${d.port || "Day " + a.day} moved from day ${a.day} to day ${to}`); }
    else if (a.action === "copy"){ draft.days.splice(to - 1, 0, copyDay(d)); dsel = to - 1; note(`Day ${a.day} copied to day ${to}`); } else bad("Unknown action."); return list(); }),
  async set_ship_location(a){
    const out = []; for (const o of a.days || []) needDay(o.day); if ((a.days || []).some(o => o.map_link && !/^https:\/\//.test(o.map_link))) bad("A map link starts with https.");
    for (const o of a.days || []){ const d = draft.days[o.day-1], L = `Day ${o.day}${d.port ? ", " + d.port : ""}`;
      edit(() => { if (o.remove){ for (const k of ["shipLink","shipAddr","shipAt","shipAsked","shipNear","dockNote","dockUntil"]) delete d[k]; note(`${L}: location of the ship removed`); return; }
        const pa = d.shipAddr || "", pl = d.shipLink || ""; if ("place" in o){ d.shipAddr = str(o.place, 160); if (!("map_link" in o) && d.shipAddr !== pa) delete d.shipLink; } if ("map_link" in o) d.shipLink = str(o.map_link, 600);
        if ((d.shipAddr || "") !== pa || (d.shipLink || "") !== pl){ delete d.shipAt; delete d.shipNear; delete d.shipAsked; note(`${L}: the ship is at ${d.shipAddr || (d.shipLink ? "the map link" : "no place")}`); }
        if ("notice" in o){ d.dockNote = str(o.notice, 220); note(`${L}: ${d.dockNote ? "new notice for guests on their way" : "notice removed"}`); if (!d.dockNote) delete d.dockUntil; } if ("notice_until" in o){ d.dockUntil = anyTime(o.notice_until); if (d.dockUntil) note(`${L}: notice ends at ${fmt(d.dockUntil)}`); } });
      const r = {day:o.day, place:d.shipAddr || "", notice:d.dockNote || "", point_on_map:o.remove ? "none" : d.shipAt ? "known" : "not found"};
      if (!o.remove && !d.shipAt && (d.shipAddr || d.shipLink)){ try { const f = await TC.api("POST", "place", {shipLink:d.shipLink || "", shipAddr:d.shipAddr || "", port:str(d.port, 60)}); edit(() => { if (f.at){ d.shipAt = f.at; r.point_on_map = f.near ? "found near " + f.near + ", the person should check the pin" : "found, the person should check the pin"; if (f.near) d.shipNear = f.near; } if (!d.shipAddr && f.name) d.shipAddr = r.place = f.name; d.shipAsked = true; }); } catch(e){ if (e.status === 401) throw e; r.point_on_map = "could not be looked up now"; } }
      if (d.dockNote && !d.shipAddr && !d.shipLink) r.problem = "Guests only see the notice together with a place. Set the place too."; out.push(r); dsel = o.day - 1; }
    renderMain(); return {days:out, info:"Without a point on the map guests get the place and the walking button, but no Uber button."}; },
  async city_page(a){
    const d = needDay(a.day), L = `Day ${a.day}, ${d.port || "no port"}`; if (!d.port) bad(`Day ${a.day} has no port yet.`);
    if (a.action === "remove"){ return edit(() => { delete d.city; S.cityRev++; note(`${L}: own city page removed`); return {done:true}; }); }
    if (a.action === "write"){ edit(() => {}); dsel = a.day - 1; const said = await cityAI(a.day - 1); const own = ownCity(draft.days[a.day-1]); if (!own || said) return {done:false, problem:said || "The city page could not be written this time."}; note(`${L}: new city page with ${(own.photos || []).length} photos`); return {done:true, page:dayView(a.day-1, true).city_page}; }
    return edit(() => { const own = ownCity(d) || (d.city = {port:d.port, lead:"", know:[], see:[], photos:[]}); if (a.lead !== undefined) own.lead = str(a.lead, 300); if (a.know) own.know = a.know.map(x => str(x, 320)).filter(Boolean).slice(0, 6); if (a.see) own.see = a.see.map(x => [str(x.name, 80), str(x.about, 320)]).filter(x => x[0]).slice(0, 6);
      if (a.take_out_photos) own.photos = (own.photos || []).filter((_, i) => !a.take_out_photos.includes(i + 1)); S.cityRev++; note(`${L}: city page changed`); dsel = a.day - 1; return {page:dayView(a.day-1, true).city_page}; }); },
  set_cruise: a => edit(() => { const ch = [];
    if ("title" in a && str(a.title)){ draft.title = str(a.title, 80); ch.push("name " + draft.title); } if ("internal_name" in a){ draft.name = str(a.internal_name, 80); ch.push("internal name"); }
    if (a.first_day){ if (!ISO.test(a.first_day)) bad("The first day is a date such as 2026-12-22."); draft.start = a.first_day; ch.push("first day " + dayText(a.first_day)); }
    for (const [k, f, w] of [["starts_at", "from", "starts at"], ["ends_at", "until", "ends at"]]) if (k in a){ const t = anyTime(a[k]); if (a[k] && !t) bad(`"${a[k]}" is not a time.`); draft[f] = t; ch.push(`${w} ${t ? fmt(t) : "no time"}`); }
    if (Number.isInteger(a.guests) && a.guests >= 0 && a.guests <= 2000){ draft.guests = a.guests; ch.push(a.guests + " guests"); } if (typeof a.open_before_start === "boolean"){ if (a.open_before_start) draft.early = true; else delete draft.early; ch.push(a.open_before_start ? "open before its start" : "opens at its start"); }
    if (Number.isInteger(a.mid_cruise_question_day)){ const n = a.mid_cruise_question_day; if (n < 0) delete draft.pulse; else { if (n > draft.days.length) bad(`There is no day ${n}.`); draft.pulse = n; } ch.push("mid-cruise question"); }
    if (ch.length) note(`Cruise: ${ch.join(", ")}`); const w = warnings().slice(0, 8); return {changed:ch, runs:rangeText({...spanOf(draft)}), ...(w.length ? {worth_a_look:w} : {})}; }),
  undo_my_last_change(){ if (run.snap !== null) bad("You already changed something in this answer. The person can use the Undo button."); const i = msgs.findLastIndex(m => m.undo && !m.undone && m.undo.sid === S.cur); if (i < 0) bad("There is nothing of yours to take back on this cruise."); const snap = msgs[i].undo.draft; edit(() => { draft = JSON.parse(snap); }); msgs[i].undone = true; note("Took back the last changes"); return {done:true, title:draft.title, days:draft.days.length}; },

  go_to(a){ const s = a.page === "cruises" ? "settings" : a.page; if (s && !me().sections.includes(s)) bad("This person's access level does not have that page."); if (s) section = s; if (a.day){ needDay(a.day); dsel = a.day - 1; section = "program"; } renderHead(); renderMain(null, true); return {open:section}; },
  async open_cruise(a){ if (!cruiseOf(a.sid)) bad("There is no cruise with that sid."); await sealUndo(); await openCruise(a.sid); if (S.cur !== a.sid) bad("That cruise could not be opened."); run.sid = S.cur; run.warned = new Set(); return {opened:true, now:aiContext()}; },
  async new_cruise(a){ const days = a.copy_program ? draft.days.map(copyDay) : null; await sealUndo(); if (saveT){ clearTimeout(saveT); saveT = null; await pushDraft(); } newCruise(); run.sid = S.cur; run.warned = new Set(); note("Started a new cruise as a draft"); if (days) edit(() => { draft.days = days.map(d => { for (const k of ["shipLink","shipAddr","shipAt","shipAsked","shipNear","dockNote","dockUntil"]) delete d[k]; return d; }); }); return {sid:S.cur, days:draft.days.length}; },
  async import_event_order(a){ const d = docOf(a.file); if (!d || !/\.xlsx$/i.test(d.name)) bad("This import needs an .xlsx file that is attached in this conversation."); const was = eo; await eoRead(d.file); return eo && eo !== was ? {opened:true, info:"The import is open on the screen and waits for the person."} : {opened:false, problem:"This file is not an Event Order with Day tabs. Build the program with read_file and write_day instead."}; },
  import_guest_list(a){ const d = docOf(a.file); if (!d) bad("That file is not attached in this conversation."); const c = cruiseOf(S.cur); if (!c || c.kind !== "published") bad("Publish this cruise first. Then it can have a guest list."); section = "guests"; renderHead(); renderMain(null, true); readGuests(d.file); return {opened:true, info:"The Guests page is reading the file. The person checks the list and saves it."}; },

  publish(){ if (!dirty()) return {prepared:false, info:"There is nothing to publish. Guests see exactly this."}; tidy(); const b = validate(); if (b) bad(b + " It cannot be published before that is fixed."); const ch = fresh() ? ["New cruise"] : changes(P(), draft); return card({title:"Ready to publish", lines:ch, go:"Review and publish", open:true, run:async () => { publishSheet(); return ""; }}); },
  discard_draft(){ if (!dirty()) return {prepared:false, info:"There are no changes to throw away."}; if (fresh()) bad("This cruise was never published. It can be discarded with the Discard button at the top."); const ch = changes(P(), draft); return card({title:"Throw away every change that is not published", lines:ch, go:"Throw away", run:async () => { draft = clone(P()); history = []; await pushDraft(); renderAll(); return "Back to the published version."; }}); },
  async change_guests(a){
    const r = await guestsNow(), l = r.list || [], lines = [], set = []; if (!canGuests()) bad("Only management changes the guest list."); 
    for (const c of a.changes || []){ const g = c.action === "add" ? null : l.find(x => x.id === c.id); if (c.action !== "add" && !g) bad(`No guest with the id ${c.id}. Read the list first.`);
      if (c.action === "remove"){ lines.push(`Remove ${g.name}, stateroom ${roomNums(g.room)}`); set.push({rm:g.id}); continue; }
      const n = {name:str(c.name !== undefined && c.name !== "" ? c.name : g && g.name, 120), room:str(c.room !== undefined && c.room !== "" ? c.room : g && g.room, 20), alt:str(c.also_answers_to !== undefined ? c.also_answers_to : g && g.alt, 60)}; if (!n.name || !/\d/.test(n.room)) bad("A guest needs a name and a stateroom number.");
      if (!g){ if (l.some(x => x.name.toLowerCase() === n.name.toLowerCase() && roomNums(x.room) === roomNums(n.room))) bad(`${n.name} is already in ${n.room}.`); lines.push(`Add ${n.name}, stateroom ${n.room}`); set.push({add:n}); }
      else { const w = [n.name !== g.name ? `name ${n.name}` : "", roomNums(n.room) !== roomNums(g.room) ? `stateroom ${roomNums(g.room)} to ${roomNums(n.room)}` : "", n.alt !== (g.alt || "") ? `also answers to ${n.alt || "nothing else"}` : ""].filter(Boolean); if (w.length){ lines.push(`${g.name}: ${w.join(", ")}`); set.push({id:g.id, to:n}); } } }
    if (!set.length) return {prepared:false, info:"Nothing would change."};
    return card({title:"Change the guest list", lines, go:"Save these changes", run:async () => { const now = (await guestsNow()).list || []; let next = now.map(x => ({...x})); for (const c of set){ if (c.add) next.push({...c.add}); else if (c.rm) next = next.filter(x => x.id !== c.rm); else next = next.map(x => x.id === c.id ? {...x, ...c.to} : x); } if (!next.length) throw new Error("This would empty the list. Use Remove the whole list on the Guests page.");
      await TC.api("PUT", "guests?sid=" + encodeURIComponent(S.cur), {list:next.map(g => ({name:g.name, room:g.room, ...(g.alt ? {alt:g.alt} : {}), ...(g.id ? {id:g.id} : {})})), file:(GL.saved && GL.saved.file) || ""}); await loadGuests(true); renderMain(); return "Saved. It counts from the next sign in."; }}); },
  async handle_feedback(a){ const all = await loaded(), l = (a.ids || []).map(id => all.find(f => String(f.id) === String(id))); if (!l.length || l.some(x => !x)) bad("One of these ids is not a rating of this cruise."); const no = str(a.note, 400);
    return card({title:a.reopen ? "Open these follow ups again" : "Mark as handled", lines:[...l.map(f => `${f.rating} of 5, ${f.topic}, day ${f.day || "?"}${f.text ? ": " + cut(f.text, 120) : ""}`), ...(no && !a.reopen ? ["What was done: " + no] : [])], go:a.reopen ? "Open again" : "Mark as handled", run:async () => { for (const f of l) await TC.api("PATCH", "feedback/" + f.id, {handled:!a.reopen, note:no}); await loadFeedback(); S.open = new Set(S.fb.filter(f => f.kind !== "recommend" && f.rating <= 2 && !f.handledAt).map(f => f.set || f.id)).size; renderHead(); return a.reopen ? "Open again." : "Marked as handled."; }}); },
  async change_team(a){ await loadUsers(); const u = a.action === "add" ? null : (S.users || []).find(x => String(x.id) === String(a.id)); if (a.action !== "add" && !u) bad("No person with that id. Read the team first."); const lv = ROLES[a.level] ? ROLES[a.level].label : "", mail = str(a.email, 120), name = str(a.name, 80);
    if (a.action === "add"){ if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) || !lv) bad("A new person needs a name, an email and an access level."); return card({title:"Add a person to the team", lines:[name, mail, lv + " access" + (a.level === "ship" ? ", " + shipOf(S.ship) : ", whole fleet")], go:"Add this person", run:async () => { const r = await TC.api("POST", "users", {name, email:mail, role:a.level, ...(a.level === "ship" ? {ships:[S.ship]} : {})}); S.users = r.users; if (section === "team") renderMain(); codeSheet(name, r.email, r.code, true); return "Added. Hand over the one-time code."; }}); }
    if (a.action === "level" && !lv) bad("Say which level."); const W = {level:[`Give ${u.name} ${lv.toLowerCase()} access`, {role:a.level}], remove:[`Remove the access of ${u.name}`, {active:false}], give_back:[`Give ${u.name} access again`, {active:true}], new_code:[`New sign in code for ${u.name}`, {reset:true}]}[a.action]; if (!W) bad("Unknown action.");
    return card({title:W[0], lines:[u.email, "Now: " + (u.active ? ROLES[u.role].label + " access" : "access removed"), ...(a.action === "new_code" ? ["The old password stops working."] : [])], go:"Confirm", run:async () => { const r = await TC.api("PATCH", "users/" + u.id, W[1]); S.users = r.users; if (section === "team") renderMain(); if (a.action === "new_code") codeSheet(u.name, u.email, r.code, false); return "Done."; }}); },
  take_cruise_off_list(a){ const c = cruiseOf(a.sid); if (!c) bad("There is no cruise with that sid."); if (a.sid === S.live) bad("Guests see this cruise right now. It cannot be taken off the list."); if (c.kind !== "published") bad("Only a published cruise can be taken off the list.");
    return card({title:"Take this cruise off the list", lines:[cruiseLabel(c), rangeText(c), "Guests never see it again. Its ratings stay."], go:"Take it off the list", any:true, run:async () => { const here = a.sid === S.cur; if (here){ clearTimeout(saveT); saveT = null; } await TC.api("DELETE", "cruises/" + encodeURIComponent(a.sid)); S.sailings = null; if (here){ S.cur = ""; try { sessionStorage.removeItem("tc-cruise"); } catch(e){} } await loadWorkspace(false, here); renderHead(); renderMain(); return "It is off the list."; }}); },
  make_report(a){ const c = cruiseOf(S.cur), ins = a.kind === "insights"; if (!c || c.kind === "draft") bad("This cruise is not published, so there is nothing to report yet."); if (ins && !me().sections.includes("insights")) bad("This access level does not get the insights report.");
    return card({title:`Official ${ins ? "guest insights" : "guest feedback"} report`, lines:[cruiseLabel(c), "It gets a number and is entered in the register."], go:"Make the report", run:async () => { const r = await TC.api("POST", "reports", {sid:SID(), kind:a.kind}); S.reports = [r.report, ...(S.reports || [])]; await repFile(r.report.id, r.report.number, a.kind); return `Report ${r.report.number} is in your downloads.`; }}); }
};
/* What the person reads while a step is done. */
const SAY = {get_program:"Reading the program", check_program:"Checking the work", get_feedback:"Reading the feedback", compare_cruises:"Comparing the cruises", get_insights:"Reading the insights", get_guests:"Reading the guest list", get_team:"Reading the team", read_file:a => "Reading " + (a.part || a.file), search_files:"Searching the files",
  add_events:"Adding events", update_events:"Changing events", delete_events:"Removing events", change_matching_events:a => a.preview ? "Looking for events" : "Changing events", write_day:a => "Writing day " + a.day, set_days:a => "Changing " + ((a.days || []).length === 1 ? "day " + a.days[0].day : "days"), change_day_list:"Changing the days", set_ship_location:"Finding the ship on the map", city_page:a => (a.action === "write" ? "Writing the city page of " : "Changing the city page of ") + ((draft.days[a.day-1] || {}).port || "this port"), set_cruise:"Changing the cruise", open_cruise:"Opening the cruise", new_cruise:"Starting a new cruise"};
/* Undo belongs to one cruise. Before another one is opened, what was done so far gets its own line with its own Undo. */
async function sealUndo(){ if (!run.edited) return; msgs.push({role:"a", text:"First part done.", changes:run.done.splice(0), undo:{sid:run.sid, draft:run.snap}, notes:[]}); run.snap = null; run.edited = false; }
async function doTool(t){
  const f = Object.prototype.hasOwnProperty.call(DO, t.name) ? DO[t.name] : null, a = t.input || {}, w = SAY[t.name]; if (busy){ busy.say = typeof w === "function" ? w(a) : w || "Working on it"; tick(); }
  const back = (c, err) => ({type:"tool_result", tool_use_id:t.id, content:cut(typeof c === "string" ? c : JSON.stringify(c), 58000), ...(err ? {is_error:true} : {})});
  if (!f) return back("This tool does not exist.", true);
  try { return back(await f(a) ?? {done:true}); } catch(e){ if (e && e.status === 401){ signedOut(); throw {code:"cancelled"}; } if (e && e.tool) return back(e.tool, true); console.error("assistant tool", t.name, e); return back((e && e.status && e.message) || "This did not work.", true); }
}

function mkEvent(o){ const t = normTime(o && o.t); if (!t || !str(o.title)) return null; return {id:uid(), t, e:normTime(o.e), title:str(o.title,120), venue:str(o.venue,80), cat:CATS[o.cat] ? o.cat : "ship", note:str(o.note,300)}; }
function mkDay(o, skipped){ const evs = []; for (const e of (Array.isArray(o && o.events) ? o.events : [])){ const x = mkEvent(e); if (x) evs.push(x); else skipped.push(str(e && e.title, 60) || "an item"); }
  return {port:str(o && o.port,60), country:str(o && o.country,60), img:"", arrive:normTime(o && o.arrive), aboard:normTime(o && o.aboard), depart:normTime(o && o.depart), note:str(o && o.note,400), events:evs}; }
const findEv = id => { for (const [i,d] of draft.days.entries()){ const k = d.events.findIndex(e => e.id === id); if (k >= 0) return [d, k, i]; } return [null,-1,-1]; };
const libs = {};
const lib = src => libs[src] || (libs[src] = new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { delete libs[src]; no(new Error("load")); }; document.head.appendChild(s); }));
/* out.max, out.pages, out.scans: how much of a file is read. out.guestTabs: sheets with such a name are not opened, they are only named in out.shut. */
async function readFile(f, out){
  const name = f.name || "file", ext = (name.includes(".") ? name.split(".").pop() : "").toLowerCase(), type = f.type || "", cut = t => String(t).slice(0, out.max || 60000);
  try {
    if (/^image\/(jpeg|png|webp|gif)$/.test(type) || ["jpg","jpeg","png","webp","gif"].includes(ext)){ out.images.push(f); out.texts.push(`[Image attached: ${name}]`); }
    else if (["xlsx","xls","xlsm","ods"].includes(ext)){ await lib("lib/xlsx.full.min.js"); const wb = XLSX.read(await f.arrayBuffer(), {type:"array"}); let t = "";
      for (const sn of wb.SheetNames){ if (out.guestTabs && out.guestTabs.test(sn)){ out.shut.push(sn); continue; } t += `\n# Sheet: ${sn}\n` + XLSX.utils.sheet_to_csv(wb.Sheets[sn], {blankrows:false}).replace(/,{3,}(?=\n|$)/g, ""); } out.texts.push(`--- File: ${name} ---` + cut(t)); }
    else if (ext === "docx"){ await lib("lib/mammoth.browser.min.js"); const r = await mammoth.extractRawText({arrayBuffer: await f.arrayBuffer()}); out.texts.push(`--- File: ${name} ---\n` + cut(r.value)); }
    else if (ext === "pdf" || type === "application/pdf"){ await lib("lib/pdf.min.js"); pdfjsLib.GlobalWorkerOptions.workerSrc = "lib/pdf.worker.min.js";
      const pdf = await pdfjsLib.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise; let t = "", chars = 0;
      for (let i = 1; i <= Math.min(pdf.numPages, out.pages || 15); i++){ const tc = await (await pdf.getPage(i)).getTextContent(); let line = ""; for (const it of tc.items){ line += it.str + (it.hasEOL ? "\n" : " "); chars += it.str.trim().length; } t += `\n# Page ${i}\n` + line; }
      if (chars < 60){ for (let i = 1; i <= Math.min(pdf.numPages, out.scans || 3); i++){ const pg = await pdf.getPage(i), vp = pg.getViewport({scale:1.6}), c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height; await pg.render({canvasContext:c.getContext("2d"), viewport:vp}).promise; const b = await new Promise(r => c.toBlob(r, "image/jpeg", .85)); if (b) out.images.push(b); } out.texts.push(`[Scanned PDF attached as page images: ${name}]`); if (pdf.numPages > (out.scans || 3)) out.notes.push(`${name}: this is a scan. I read the first ${out.scans || 3} of ${pdf.numPages} pages.`); }
      else out.texts.push(`--- File: ${name} ---` + cut(t)); }
    else if (/^text\//.test(type) || ["csv","tsv","txt","md","json","ics"].includes(ext)) out.texts.push(`--- File: ${name} ---\n` + cut(await f.text()));
    else out.notes.push(`${name}: I cannot read this file type yet. Use Excel, Word, PDF, a photo or pasted text.`);
  } catch(e){ out.notes.push(`${name}: I could not open this file.`); }
}
function addFiles(list){ if (!me().edit) return; for (const f of [...list].slice(0, 6 - files.length)) files.push(f); aiOpen = true; renderFiles(); renderLog(); $("#aiText").focus(); }
function renderFiles(){ $("#aiFiles").innerHTML = files.map((f,i) => `<span>${esc(f.name || "Pasted image")}<button data-c="rmfile" data-i="${i}" aria-label="Remove ${esc(f.name||"file")}">&times;</button></span>`).join(""); }
/* The line while it works: what it is doing, how many changes are in, how long it takes. */
function tick(){ const el = $("#aiWait"); if (!el || !busy) return; const n = run ? run.done.length : 0; el.textContent = `${busy.say || "Thinking"}${n ? `, ${n} ${n === 1 ? "change" : "changes"} so far` : ""}, ${Math.round((Date.now() - busy.t0) / 1000)} s`; }
function cardHTML(c, i, k){
  return `<div class="ai-card ${c.state === "done" ? "ok" : ""}"><b>${esc(c.title)}</b><ul>${lis(c.lines, 8)}</ul>${c.state === "done" ? `<p class="st">${esc(c.said || "Done.")}</p>` : c.state === "no" ? `<p class="st">Not done.</p>` : `${c.said ? `<p class="warn">${esc(c.said)}</p>` : ""}<div class="acts"><button class="cw-btn" data-c="aiok" data-i="${i}" data-k="${k}" ${c.state === "busy" ? "disabled" : ""}>${c.state === "busy" ? "One moment" : esc(c.go)}</button><button class="cw-link" data-c="aino" data-i="${i}" data-k="${k}">Not now</button></div>`}</div>`;
}
function renderLog(){
  const log = $("#aiLog"), sug = (t, l, s) => `<button data-c="sug" data-t="${esc(t)}"><span>${l}<small>${s}</small></span>${CHEV}</button>`;
  $("#aiPanel").hidden = !aiOpen; $("#aiSend").disabled = !!busy;
  if (!aiOpen) return;
  if (!msgs.length && !busy){ log.innerHTML = me().edit
    ? `<div class="ai-intro"><h3>What do you <em>need?</em></h3><p>Say it in plain words, for one day or the whole cruise. I change your draft and list every change. You check it, then you publish.</p><div class="ai-sug">
        ${sug("file","Update the program from a file","One day or many: Excel, Word, PDF or a photo")}
        ${sug("Check every day of this cruise. Fix what is clearly wrong, and tell me what I need to decide.","Check the whole cruise","Missing times, double entries, two events in one place")}
        ${sug("Write a warm, short note for every day that has no note yet, based only on that day's program.","Write the missing day notes","For every day, from what is in the program")}
        ${sug("Summarize the guest feedback so far: what guests love, what needs attention, and three actions for the team today.","Summarize guest feedback","What guests love and what needs attention")}</div></div>`
    : `<div class="ai-intro"><h3>What do you want to <em>know?</em></h3><p>Ask about guest feedback and the program. Your access is view only, so I change nothing.</p><div class="ai-sug">
        ${sug("Summarize the guest feedback so far: what guests love, what needs attention, and three actions for the team.","Summarize guest feedback","What guests love and what needs attention")}
        ${sug("Compare this cruise with the one before it. What got better and what got worse?","Compare the cruises","What got better and what got worse")}</div></div>`;
    return; }
  log.innerHTML = msgs.map((m,i) => m.role === "u"
    ? `<div class="msg u">${esc(m.text)}${(m.files||[]).map(f => `<span class="chip">${esc(f)}</span>`).join("")}</div>`
    : `<div class="msg a ${m.err?"err":""}"><span class="who">Assistant</span>${esc(m.text)}${m.changes && m.changes.length ? `<ul class="chg"><b>${m.undone ? "Undone" : `Changed in your draft (${m.changes.length})`}</b>${m.changes.slice(0, m.all ? 999 : 10).map(c => `<li>${esc(c)}</li>`).join("")}${m.changes.length > 10 && !m.all ? `<li><button class="cw-link" data-c="aimore" data-i="${i}">Show all ${m.changes.length}</button></li>` : ""}</ul>` : ""}${(m.notes||[]).map(x => `<p class="warn">${esc(x)}</p>`).join("")}${(m.cards||[]).map((c, k) => cardHTML(c, i, k)).join("")}${m.undo && !m.undone ? `<button class="cw-link" data-c="undo" data-i="${i}">Undo these changes</button>` : ""}</div>`).join("")
    + (busy ? `<div class="msg wait"><i></i><span id="aiWait">Thinking</span><button class="cw-link" data-c="stop">Stop</button></div>` : "");
  tick(); log.scrollTop = log.scrollHeight;
}
/* Plain words only: no stars or headings, and a dash between two times becomes "to". */
const plainReply = t => String(t || "").replace(/\r/g, "").replace(/\*\*|__|`/g, "").replace(/^#+\s*/gm, "").replace(/^[ \t]*[-*•][ \t]+/gm, "").replace(/(\d|[AP]M)[ \t]*[‒-―][ \t]*(?=\d)/g, "$1 to ").replace(/[ \t]*[‒-―][ \t]*/g, ", ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 6000);
const ERR = {cancelled:"Stopped.", net:"The connection was lost. Send it again."};
async function send(text){
  text = String(text ?? "").trim().slice(0, 12000); if (!me().edit) files.length = 0; if ((!text && !files.length) || busy) return; const fl = files.splice(0);
  const box = $("#aiText"); box.value = ""; box.style.height = ""; renderFiles();
  const req = text || "Update the program from the attached file.";
  msgs.push({role:"u", text:req, files:fl.map(f => f.name || "Pasted image")});
  const ctl = new AbortController(), notes = []; busy = {ctl, t0:Date.now(), say:fl.length ? "Reading the file" : "Thinking"}; run = {sid:S.cur, snap:null, done:[], cards:[], warned:new Set(), edited:false}; aiOpen = true; renderLog(); waitT = setInterval(tick, 1000);
  let reply = "", fault = null, readable = true;
  try {
    if (!LIVE() || !S.ai) throw {code:"none"};
    if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();      /* what is being typed on the page belongs to the draft first */
    if (fl.length){ const n = docs.length + aiImgs.length; await takeFiles(fl, notes); readable = docs.some(d => fl.some(f => (f.name || "Pasted image") === d.name)) || docs.length + aiImgs.length > n; }
    if (!readable) throw {code:"nofile"};
    warnings().forEach(w => run.warned.add(w));      /* what stood out before is not news */
    const fresh1 = docs.filter(d => fl.some(f => (f.name || "Pasted image") === d.name)), older = docs.filter(d => !fresh1.includes(d));
    const body = aiContext() + (fresh1.length ? "\n\nATTACHED BY THE TEAM NOW:\n" + fresh1.map(d => d.parts.length || d.shut.length ? docText(d) : `[Picture: ${d.name}]`).join("\n\n") : "") + (older.length ? `\n\nATTACHED EARLIER, still there for read_file: ${older.map(d => d.name).join(", ")}` : "") + "\n\nREQUEST FROM THE TEAM:\n" + req;
    const talk = [...chat.slice(-10), {role:"user", content:[...aiImgs.map(x => ({type:"image", source:{type:"base64", media_type:x.type, data:x.data}})), {type:"text", text:body}]}];
    let quick = false, slow = 0;
    for (let n = 0; ; n++){
      if (n >= 40){ reply = "I stopped here because this took very many steps. What is done is in your draft. Tell me to go on and I continue."; break; }
      const r = await aiStep(talk, quick, ctl.signal); if (ctl.signal.aborted) throw {code:"cancelled"};
      if (r.slow){ if (++slow > 2) throw {code:"server", msg:"The assistant took too long this time. Please send it again."}; quick = true; continue; }
      slow = 0; quick = false; const calls = (r.content || []).filter(b => b.type === "tool_use");
      if (!calls.length){ reply = (r.content || []).filter(b => b.type === "text").map(b => b.text).join("\n"); break; }
      talk.push({role:"assistant", content:r.content}); const back = [];
      for (const t of calls){ if (ctl.signal.aborted) throw {code:"cancelled"}; back.push(await doTool(t)); }
      talk.push({role:"user", content:back}); busy.say = "Thinking"; tick();
    }
  } catch(e){ fault = e || {}; if (!fault.code) console.error("assistant", e); }
  finally {
    clearInterval(waitT); busy = null; const w = run; run = null;
    const said = fault ? (fault.code === "none" ? NO_AI() : fault.code === "nofile" ? "I could not read what you attached." : fault.msg || ERR[fault.code] || "Something went wrong. Send it again.") + (w.done.length ? " What was done until then is in your draft." : "") : plainReply(reply) || (w.done.length || w.cards.length ? "Done." : "Nothing to change.");
    msgs.push({role:"a", text:said, changes:w.done, undo:w.edited && w.done.length ? {sid:w.sid, draft:w.snap} : null, notes, cards:w.cards, err:!!fault && fault.code !== "cancelled" && fault.code !== "none"});
    const about = (w.done.length ? "\n[Changed in the draft: " + cut(w.done.join("; "), 1800) + "]" : "") + (w.cards.length ? "\n[Prepared, waiting for the person: " + w.cards.map(c => c.title).join("; ") + "]" : "");
    chat.push({role:"user", content:req + (fl.length ? "\n[Attached: " + fl.map(f => f.name || "a picture").join(", ") + "]" : "")}, {role:"assistant", content:said + about});
    renderLog();
  }
}
/* A card: the person decides. The first click asks, the second one does it, like everywhere in the workspace. */
async function cardGo(b){
  const m = msgs[+b.dataset.i], c = m && m.cards && m.cards[+b.dataset.k]; if (!c || c.state === "busy" || c.state === "done") return; if (busy){ toast("One moment, the assistant is still working."); return; }
  if (!c.any && c.sid !== S.cur){ toast("This is about another cruise. Open that cruise first."); return; }
  if (!c.open && !sure(b, "Click again to confirm")) return;
  if (c.open){ c.run(); return; }
  c.state = "busy"; c.said = ""; renderLog();
  try { c.said = await c.run(); c.state = "done"; const last = chat[chat.length-1]; if (last && last.role === "assistant") last.content += `\n[The person confirmed: ${c.title}]`; }
  catch(e){ if (e && e.status === 401) return signedOut(); c.state = ""; c.said = (e && e.message) || "This did not work. Try again."; }
  renderLog();
}

/* ---------- the live site: the server keeps the program, the shared draft, the team and the ratings ---------- */
const LIVE = () => TC.store.api === true;
const S = {ship:"", ships:[], fleet:false, cur:"", live:"", cruises:[], base:null, reports:null, ver:0, by:"", at:null, draftVer:0, draftBy:"", draftAt:null, activity:[], open:0, users:null, fb:null, links:null, cl:null, sailings:null, example:false, ins:null, insExample:false, ai:false, pulse:null, loadedAt:0, cityBusy:"", cityFound:null, cityRev:0};
const who = () => (TC.store.user && TC.store.user.name) || "";
const clock = ts => ts ? new Date(ts).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"}) : "";
const dayClock = ts => { if (!ts) return ""; const d = new Date(ts); return (d.toDateString() === new Date().toDateString() ? "today" : d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"})) + " at " + clock(ts); };
/* The same program with its fields always in the same order, so "is anything different" never trips over formatting. */
const canon = p => JSON.stringify({title:str(p.title,120), name:str(p.name,80), start:p.start||null, from:p.from||"", until:p.until||"", early:p.early === true, pulse:Number.isInteger(p.pulse) ? p.pulse : null, guests:p.guests ?? null, days:(p.days||[]).map(d => ({port:d.port||"", country:d.country||"", img:d.img||"", arrive:d.arrive||"", aboard:d.aboard||"", depart:d.depart||"", note:d.note||"", by:d.by||"", ship:[d.shipLink||"", d.shipAddr||"", d.shipAt||"", d.dockNote||"", d.dockUntil||""], city:d.city ? [d.city.port||"", d.city.lead||"", d.city.know||[], d.city.see||[], (d.city.photos||[]).map(x => [x.src, x.by||"", x.lic||"", x.page||""])] : null,
  events:(d.events||[]).map(e => ({id:e.id, t:e.t||"", e:e.e||"", title:e.title||"", venue:e.venue||"", cat:e.cat||"ship", note:e.note||""}))}))});

/* From when to when a cruise runs, as text that compares the way the moments do (the same rule as server/cruises.mjs). */
const z2 = v => String(v).padStart(2, "0"), isoOf = d => d.getFullYear() + "-" + z2(d.getMonth()+1) + "-" + z2(d.getDate());
const spanOf = p => (p && ISO.test(p.start || "") ? {a:p.start + "T" + (normTime(p.from) || "00:00"), b:isoOf(TC.dateFor(p, Math.max(1, (p.days || []).length) - 1)) + "T" + (normTime(p.until) || "23:59")} : {a:"", b:"9999"});
const dayText = (iso, o) => new Date(iso.slice(0, 10) + "T12:00").toLocaleDateString("en-US", o || {month:"short", day:"numeric", year:"numeric"});
const whenText = (iso, hm) => dayText(iso, {weekday:"short", month:"short", day:"numeric", year:"numeric"}) + (hm ? ", " + fmt(hm) : "");
const rangeText = c => (c.a ? `${dayText(c.a)}${c.a.slice(11) !== "00:00" ? ", " + fmt(c.a.slice(11)) : ""} to ${dayText(c.b)}${c.b.slice(11) !== "23:59" ? ", " + fmt(c.b.slice(11)) : ""}` : "no dates yet");
const STATE = {running:"Running", coming:"Coming", ended:"Ended"};
const cruiseLabel = c => c.name || c.title || "New cruise";
/* The standard time at which one cruise ends and the next one begins, on the day guests leave and new guests board. */
const SWAP = "12:00";
/* Which cruise guests see for a given list and moment: the one that is running, and of two the one that started later.
   None is running: the very next one, if it is open for guests before its start (early), and otherwise none.
   The same rule as the server (server/cruises.mjs). */
const pick = (list, now) => { const on = list.filter(x => x.a <= now && now <= x.b).sort((x, y) => x.a === y.a ? (x.sid < y.sid ? -1 : 1) : (x.a < y.a ? 1 : -1))[0]; if (on) return on;
  const next = list.filter(x => x.a > now).sort((x, y) => x.a === y.a ? (x.sid < y.sid ? -1 : 1) : (x.a < y.a ? -1 : 1))[0]; return next && next.early === true ? next : null; };
/* Which cruise guests see once the open draft is published. New dates can move a cruise in front of guests, or away from them. */
const liveAfter = () => { if (!S.now) return S.live; const hit = pick([...S.cruises.filter(c => c.kind !== "draft" && c.sid !== S.cur).map(c => ({sid:c.sid, a:c.a, b:c.b, early:c.early === true})), {sid:S.cur, ...spanOf(draft), early:draft.early === true}], S.now); return hit ? hit.sid : ""; };
/* From when guests see a cruise, the way the lists say it: "Sat, Dec 5, 12:00 PM". */
const startOfCruise = c => (c && c.a ? dayText(c.a, {weekday:"short", month:"short", day:"numeric"}) + ", " + fmt(c.a.slice(11)) : "its first day");
/* When guests get to see a cruise that has not started, as the end of a sentence. */
const seenFrom = c => (c && c.early === true ? "before it starts, as soon as no other cruise is running" : "from " + startOfCruise(c));
/* Which cruise was open last time on this device. */
const prefShip = () => { try { return sessionStorage.getItem("tc-ws-ship") || ""; } catch(e){ return ""; } };
const pref = () => { try { return sessionStorage.getItem("tc-cruise") || ""; } catch(e){ return ""; } };
const cruiseOf = sid => (S.cruises || []).find(c => c.sid === sid) || null;
async function loadWorkspace(first, force, want, ship){
  const asked = ship ? "" : want || S.cur || pref(), at = ship || S.ship || prefShip(), r = await TC.api("GET", "workspace?cruise=" + encodeURIComponent(asked) + (at ? "&ship=" + encodeURIComponent(at) : "")), prevVer = S.ver, prevOpen = S.open, moved = r.cruise !== S.cur;
  TC.store.user = r.user; TC.role = r.user.role;
  if (!first) TC.seen(r.build);          /* a newer version of the app is live: this tab refreshes itself at a quiet moment */
  try { if (r.word) localStorage.setItem("tc-word", r.word); else localStorage.removeItem("tc-word"); } catch(e){}      /* this device opens the guest app without a guest sign in */
  if (S.ship !== (r.ship || "")){ GP.crew = null; GP.crewAt = 0; }
  Object.assign(S, {ship:r.ship || "", ships:Array.isArray(r.ships) ? r.ships : [], gate:!!r.gate, cur:r.cruise || "", live:r.live || "", near:r.near || r.live || "", opens:typeof r.opens === "string" ? r.opens : "", cruises:Array.isArray(r.cruises) ? r.cruises : [], base:r.program || null, ver:r.ver, by:r.publishedBy, at:r.publishedAt, activity:r.activity, open:r.openFollowUps, openFraud:r.openFraud || 0, ai:!!r.ai, home:/^https:\/\/[a-z0-9.-]+\/$/i.test(r.home || "") ? r.home : "", pulse:typeof r.pulse === "string" ? r.pulse : S.pulse, now:typeof r.now === "string" ? r.now : "", loadedAt:Date.now()});
  try { sessionStorage.setItem("tc-cruise", S.cur); sessionStorage.setItem("tc-ws-ship", S.ship); } catch(e){}
  /* The guest side of this device follows the same rule as every phone: if the open cruise is the one guests see, its newest version is handed over. */
  if (r.program && r.ver > 0 && r.cruise === r.live){ TC.onShip({id:S.ship, name:shipOf(S.ship)}); TC.heard({sid:r.cruise, ship:{id:S.ship, name:shipOf(S.ship)}, brand:(cruiseOf(r.cruise) || {}).brand || null}, r.cruise); TC.offer(r.program, r.cruise, r.ver); }
  const sd = r.draft || {}, theirs = sd.draft && Array.isArray(sd.draft.days) && sd.draft.days.length ? sd.draft : null;
  if (first || force || moved || sd.ver > S.draftVer){
    if (!first && !moved && theirs && sd.by && sd.by !== who()) toast(`${sd.by} changed the draft. You now see their version.`);
    draft = theirs || clone(S.base || (none() ? {title:"", start:null, days:[blankDay()]} : TC.program)); S.draftVer = sd.ver || 0; S.draftBy = theirs ? sd.by || "" : ""; S.draftAt = theirs ? sd.at || null : null;
    if (moved){ dsel = Math.max(0, dayNow(draft)); history = []; S.fb = S.ins = S.reports = S.part = null; fbDay = "all"; S.example = S.insExample = false; }
  }
  if (!first && !moved && r.ver !== prevVer && r.publishedBy && r.publishedBy !== who()) toast(`${r.publishedBy} published a new version of this cruise.`);
  if (!first && r.openFollowUps > prevOpen) toast("A new low rating needs follow up.");
}
/* Another cruise is opened: what was typed a moment ago is saved first, then everything on screen belongs to that cruise. */
async function openCruise(sid, where){
  if (sid === S.cur && !where) return;
  if (saveT){ clearTimeout(saveT); saveT = null; await pushDraft(); }
  /* The open cruise changes only when the server has answered, so the numbers of one cruise never stand under the name of another. */
  try { await loadWorkspace(false, true, sid); } catch(e){ if (e.status === 401) return signedOut(); renderHead(); return toast("That cruise could not be opened. Check the connection."); }
  BR.edit = null; if (where) section = where;
  if (!me().sections.includes(section)) section = me().sections[0];
  renderHead(); renderMain(null, true);
}
/* Another ship is opened: its nearest cruise comes with it. What was typed a moment ago is saved first. */
async function openShip(id){
  if (id === S.ship) return; if (saveT){ clearTimeout(saveT); saveT = null; await pushDraft(); }
  const was = S.cur;
  try { S.cur = ""; await loadWorkspace(false, true, "", id); } catch(e){ S.cur = was; if (e.status === 401) return signedOut(); renderHead(); return toast("That ship could not be opened. Check the connection."); }
  BR.edit = null; renderHead(); renderMain(null, true); if (section === "feedback" && !none()) loadFeedback();
}
/* ---------- The Event Order. The team chooses the Excel file of a cruise. It is opened here in the browser (site/eo.js):
   only the Itinerary and the Day tabs, never a tab with guests on it. Dates, ports, times, venues and titles are copied
   exactly as they stand in the file. The AI only says, row by row, whether guests should see it and what kind of thing
   it is. The result is the draft of the open cruise. What was left out and what should be looked at is listed, so
   nothing disappears and nothing is corrected without the team seeing it. ---------- */
let eo = null, eoLast = null;      /* eo: the file that was chosen and read, waiting for "Build the program". eoLast: what the last import said */
const EO_ERR = {"old-browser":"This browser cannot open Excel files. Use a current Chrome, Edge, Safari or Firefox.", "old-format":"This is an old Excel file (.xls). Open it in Excel, save it as .xlsx and choose that file.", "not-xlsx":"This file could not be opened. Choose the Event Order as an Excel file (.xlsx)."};
const plainName = v => String(v || "").toLowerCase().replace(/\([^)]*\)/g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, "");
const shipVenue = v => VENUES.find(x => plainName(x) === plainName(v)) || "";
/* Without the AI every row is taken over. Its kind is read from plain words in the title, so the day is still sorted on the page. */
const guessCat = t => { const x = String(t).toLowerCase();
  return /breakfast|lunch|dinner|brunch|buffet|cocktail|\bbar\b|coffee|\btea\b|snack|restaurant/.test(x) ? "dining" : /show|music|movie|concert|karaoke|magic|entertainment|pianist|\bdj\b|dance/.test(x) ? "show"
    : /yoga|stretch|wellness|massage|fitness|\bspa\b|meditation/.test(x) ? "wellness" : /ashore|excursion|\btour\b|market|\bwalk|shuttle|museum/.test(x) ? "ashore" : /\btalk\b|lecture|session|presentation/.test(x) ? "meet" : /class|workshop|tasting|lesson|\bgame|quiz|trivia/.test(x) ? "act" : "ship"; };
async function eoRead(file){
  try { await lib("eo.js"); } catch(e){ toast("The reader for Excel files could not be loaded. Check the connection and choose the file again."); return; }
  try {
    const wb = await TCEO.open(file), it = wb.tabs.find(t => t.kind === "itinerary"), num = t => +(/\d+/.exec(t.name) || [0])[0], dayTabs = wb.tabs.filter(t => t.kind === "day").sort((a, b) => num(a) - num(b));
    if (!dayTabs.length){ toast("No Day tabs in this file. An Event Order has one tab for each day, named Day 1, Day 2 and so on."); return; }
    const calls = it ? TCEO.itinerary(await wb.rows(it)) : null, days = [];
    for (const t of dayTabs){ const d = TCEO.day(await wb.rows(t)); days.push({tab:t.name, facts:d.facts || {}, items:d.items}); }
    eo = {sid:S.cur, name:file.name || "Event Order", calls, days, read:[...(it && calls ? [it.name] : []), ...dayTabs.map(t => t.name)], not:wb.tabs.filter(t => !t.kind).map(t => t.name)};
    eoSheet();
  } catch(e){ toast(EO_ERR[e && e.message] || EO_ERR["not-xlsx"]); }
}
/* The question before anything changes: what was found in the file, what is read and what is never opened. */
function eoSheet(){
  const n = eo.days.length, rows = eo.days.reduce((k, d) => k + (d.items ? d.items.length : 0), 0), dates = eo.calls ? [...new Set(eo.calls.map(c => c.date))].sort() : [];
  const replaces = draft.days.some(d => d.events.length || d.port);
  TC.sheet("Event Order", `<div><span class="caps">${esc(eo.name)}</span><h2 id="dlgTitle">Build the program <em>from this file?</em></h2>
    <p class="lede">${n} ${n === 1 ? "day" : "days"} and ${rows} ${rows === 1 ? "row" : "rows"}${dates.length ? `, ${esc(dayText(dates[0]))} to ${esc(dayText(dates.at(-1)))}` : ""}. ${replaces ? "It replaces the days in the draft of this cruise. City pages, photos and day notes stay with their ports." : "It fills the draft of this cruise."} Nothing reaches guests until you publish.</p></div>
    <div><span class="caps">Read from the file</span><ul class="cw-list"><li>${eo.read.map(esc).join(", ")}</li></ul></div>
    ${eo.not.length ? `<div><span class="caps">Never opened</span><ul class="cw-list"><li>${eo.not.map(esc).join(", ")}</li></ul></div>` : ""}
    <p class="cw-hint">${S.ai ? "The file stays on your computer. The rows of the Day tabs go to the AI, which marks what is for guests and what is only for the team. Dates, times, venues and titles are copied from the file as they are." : "The AI is not switched on for this site, so every row is taken over and nothing is left out. Read each day before you publish."}</p>
    <button class="btn" data-c="eogo">Build the program</button><button class="btn out" data-act="close">Cancel</button>`);
}
async function eoGo(b){
  if (!eo || b.disabled) return; const job = eo; eo = null; b.disabled = true;
  if (job.sid !== S.cur){ TC.closeSheet(); toast("Another cruise is open now. Choose the file again."); return; }
  const n = job.days.length, say = t => { if (b.isConnected) b.textContent = t; }, left = [], look = [], notes = [], days = new Array(n);
  const dates = job.calls ? [...new Set(job.calls.map(c => c.date))].sort() : [], start = dates[0] || "", known = {}; let off = !S.ai, asked = false, failed = 0, done = 0;
  for (const d of [...draft.days, ...((S.base || {}).days || [])]) if (d.port && d.country && !known[plainName(d.port)]) known[plainName(d.port)] = d.country;
  if (!job.calls) look.push("No Itinerary tab with dates and ports was found. Ports and times come from the Day tabs. Set the first day of the cruise by hand.");
  else if (dates.length !== n) look.push(`The Itinerary tab has ${dates.length} ${dates.length === 1 ? "date" : "dates"}, the file has ${n} Day ${n === 1 ? "tab" : "tabs"}. Check that every day has the right port.`);
  if (off) look.push("The AI is not switched on for this site. Every row was taken over and nothing was left out. Read each day before you publish.");
  /* What the team already made for a port stays with that port: its city page and its chosen photo. The note of a day stays when the day keeps its port. */
  const old = draft.days.map(x => clone(x)), keepWork = (day, i) => { const same = old.find(x => x.port && plainName(x.port) === plainName(day.port)), here = old[i] && plainName(old[i].port) === plainName(day.port) ? old[i] : null;
    if (same){ if (same.city) day.city = same.city; if (same.img) day.img = same.img; if (!day.country && same.country) day.country = same.country; }
    if (here){ if (here.note) day.note = here.note; if (here.by) day.by = here.by; for (const k of ["shipLink","shipAddr","shipAt","dockNote","dockUntil"]) if (here[k]) day[k] = here[k]; }
    return day; };
  const one = async i => {
    const d = job.days[i], f = d.facts, L = `Day ${i + 1}`, date = start ? isoOf(TC.dateFor({start}, i)) : "", calls = (job.calls || []).filter(c => c.date === date), call = calls[0] || null, tabT = k => TCEO.timeOf(f[k]);
    const port = call ? call.port : String(f.port || "").trim(), agree = !call || !f.port || plainName(call.port) === plainName(f.port);
    const pickT = k => call ? (call[k] || (agree ? tabT(k) : "")) : tabT(k), arrive = pickT("arrive"), depart = pickT("depart");
    if (calls.length > 1) look.push(`${L}: the Itinerary tab lists ${calls.map(c => c.port).join(" and ")} for ${dayText(date)}. The program shows ${call.port}.`);
    if (!agree) look.push(`${L}: the Itinerary tab says ${call.port}, the ${d.tab} tab says ${f.port}. The program follows the Itinerary tab.`);
    else if (call) for (const [k, word] of [["arrive", "Arrival"], ["depart", "Departure"]]) if (call[k] && tabT(k) && call[k] !== tabT(k)) look.push(`${L}: ${word} is ${fmt(call[k])} in the Itinerary tab and ${fmt(tabT(k))} in the ${d.tab} tab. The program follows the Itinerary tab.`);
    if (!port) look.push(`${L}: no port was found for this day.`);
    if (!d.items){ look.push(`${L}: the agenda was not found on the ${d.tab} tab. It needs a line with START, END, VENUE and EVENT/ITEM. Add the events of this day by hand.`); days[i] = keepWork(mkDay({port, country:known[plainName(port)] || "", arrive, aboard:tabT("aboard"), depart, events:[]}, []), i); return; }
    const timed = d.items.filter(x => x.t), untimed = d.items.filter(x => !x.t);
    if (untimed.length) look.push(`${L}: no start time, so not taken over: ${untimed.slice(0, 6).map(x => x.title + (x.tRaw ? ` (written as "${x.tRaw}")` : "")).join(", ")}${untimed.length > 6 ? ` and ${untimed.length - 6} more` : ""}.`);
    for (const x of timed){ if (x.eRaw && !x.e) look.push(`${L}, ${x.title}: the end time is written as "${x.eRaw}" and could not be read. It was left empty.`);
      else if (x.e && mins(x.e) < mins(x.t) && mins(x.e) > 360) look.push(`${L}, ${x.title}: it ends at ${fmt(x.e)}, before it starts at ${fmt(x.t)}. It was copied as it stands in the file.`); }
    let ans = null;
    if (!off && timed.length) for (let k = 0; k < 2 && !ans && !off; k++){
      try { const first = !asked; asked = true; ans = await TC.api("POST", "eo", {first, file:job.name, port, venues:VENUES, rows:timed.map(x => [x.t, x.e, x.venue, x.title, x.notes])}); }
      catch(e){ if (e.status === 401) throw e; if (e.status === 503 || e.status === 429){ off = true; look.push(e.status === 429 ? e.message + " The rows after that were taken over as they are." : "The AI is not switched on for this site. Every row was taken over and nothing was left out. Read each day before you publish."); } } }
    if (!ans && !off && timed.length){ failed++; look.push(`${L}: the AI did not answer for this day. Every row was taken over and nothing was left out. Read it before you publish.`); }
    const v = ans && Array.isArray(ans.rows) ? ans.rows : [], events = [];
    timed.forEach((x, k) => { const a = v[k] || {keep:true, cat:guessCat(x.title), venue:"", note:""};
      if (!a.keep){ left.push(`${L}, ${fmt(x.t)}: ${x.title}`); return; }
      events.push({t:x.t, e:x.e, title:x.title, venue:(VENUES.includes(a.venue) ? a.venue : "") || shipVenue(x.venue) || x.venue, cat:CATS[a.cat] ? a.cat : guessCat(x.title), note:a.note || ""});
      if (a.note) notes.push(`${L}, ${x.title}: ${a.note}`); });
    for (const c of (ans && Array.isArray(ans.check) ? ans.check : [])) look.push(`${L}: ${c}`);
    days[i] = keepWork(mkDay({port, country:(ans && ans.country) || known[plainName(port)] || "", arrive, aboard:tabT("aboard"), depart, events}, []), i);
    say(`Reading the file, day ${++done} of ${n}`);
  };
  try {
    say(`Reading the file, day 1 of ${n}`); await one(0);                                 /* the first day alone, so the import is counted once */
    for (let i = 1; i < n; i += 2) await Promise.all([one(i), i + 1 < n ? one(i + 1) : null]);
  } catch(e){ TC.closeSheet(); if (e && e.status === 401) return signedOut(); toast("The file could not be read to the end. Nothing was changed."); return; }
  const dayNo = t => { const m = /^Day (\d+)/.exec(t); return m ? +m[1] : 0; }; for (const list of [look, left, notes]) list.sort((x, y) => dayNo(x) - dayNo(y));      /* in the order of the days, whichever day was answered first */
  const before = JSON.stringify(draft), ev = days.reduce((k, d) => k + d.events.length, 0);
  history.push(before); draft.days = days; if (LIVE()) draft.sid = S.cur; dsel = 0;
  if (start && start !== draft.start){ if (draft.start) look.unshift(`The first day of this cruise was ${dayText(draft.start)}. It is now ${dayText(start)}, as the Itinerary tab says.`); draft.start = start; }
  eoLast = {sid:S.cur, name:job.name, n, ev, left, look, notes};
  section = "program"; changed(true, null, true); eoResult();
}
function eoResult(){
  const r = eoLast; if (!r) return;
  TC.sheet("Event Order", `<div><span class="caps">${esc(r.name)}</span><h2 id="dlgTitle">The program is in <em>your draft</em></h2>
    <p class="lede">${r.n} ${r.n === 1 ? "day" : "days"} and ${r.ev} ${r.ev === 1 ? "event" : "events"}.${r.left.length ? ` ${r.left.length} ${r.left.length === 1 ? "row was" : "rows were"} left out as not for guests.` : ""} Read it on the Program page, then publish. Guests see nothing until then.</p></div>
    ${r.look.length ? `<div><span class="caps">Look at these (${r.look.length})</span><ul class="cw-list">${lis(r.look, 40)}</ul></div>` : ""}
    ${r.left.length ? `<div><span class="caps">Left out, not for guests (${r.left.length})</span><ul class="cw-list">${lis(r.left, 60)}</ul></div>` : ""}
    ${r.notes.length ? `<div><span class="caps">Notes guests will read (${r.notes.length})</span><ul class="cw-list">${lis(r.notes, 30)}</ul></div>` : ""}
    <button class="btn" data-act="close">Open the program</button>`);
}
/* When guests see a cruise, changed on its own: no draft, no review of the whole program. The sheet is the question,
   Save is the answer. The server publishes the newest program of that cruise again with the new times. */
function timesSheet(sid){
  const c = cruiseOf(sid); if (!c || !c.a) return; const long = {weekday:"long", month:"long", day:"numeric"};
  TC.sheet("Cruise times", `<div><span class="caps">${esc(cruiseLabel(c))}</span><h2 id="dlgTitle">When guests <em>see this cruise</em></h2><p class="lede">Between these two moments. Before and after, guests see the welcome page or the cruise that is running then.</p></div>
    <div class="field"><label class="caps" for="tmFrom">Starts ${esc(dayText(c.a, long))} at</label><input id="tmFrom" type="time" value="${esc(c.from || "")}"></div>
    <div class="field"><label class="caps" for="tmUntil">Ends ${esc(dayText(c.b, long))} at</label><input id="tmUntil" type="time" value="${esc(c.until || "")}"><small>Ship time. The standard is 12:00 PM for both. An empty field means the whole day.</small></div>
    ${c.state === "coming" ? `<div class="field" id="tmEarly"><span class="caps" id="tmEarlyL">Guests see it</span><div class="opts" role="group" aria-labelledby="tmEarlyL"><button type="button" data-c="tmearly" data-v="0" aria-pressed="${c.early !== true}">From its start</button><button type="button" data-c="tmearly" data-v="1" aria-pressed="${c.early === true}">Before its start too</button></div>
      <small>Before its start too: guests see this cruise right away, as long as no other cruise is running. Until the first day it tells them when the cruise begins. Its numbers still count from the start.</small></div>` : ""}
    <p class="err" id="err" role="alert"></p>
    <button class="btn" data-c="timesgo" data-sid="${esc(sid)}">Save, live within a minute</button><button class="btn out" data-act="close">Cancel</button>`);
}
async function timesGo(b){
  if (b.disabled) return; const sid = b.dataset.sid, from = document.getElementById("tmFrom").value, until = document.getElementById("tmUntil").value, err = document.getElementById("err");
  b.disabled = true; const was = b.textContent; b.textContent = "Saving";
  try {
    if (saveT){ clearTimeout(saveT); saveT = null; await pushDraft(); }       /* what was typed a moment ago is saved first, so nothing is lost when the draft comes back with the new times */
    const on = document.querySelector('#tmEarly [aria-pressed="true"]');      /* the choice is only asked for a cruise that has not started. Not asked: it stays as it is */
    await TC.api("PUT", "cruises/" + encodeURIComponent(sid) + "/times", {from, until, ...(on ? {early:on.dataset.v === "1"} : {})});
    await loadWorkspace(false, true); S.sailings = null; TC.closeSheet(); renderAll(); toast(sid === S.live && (cruiseOf(sid) || {}).state === "coming" ? "Saved. Guests see this cruise now." : "Times saved. Guest phones follow within a minute.");
  } catch(e){ if (e.status === 401){ TC.closeSheet(); return signedOut(); } b.disabled = false; b.textContent = was; if (err) err.textContent = e.message || "The times could not be saved. Check the connection."; }
}
/* A new cruise starts as a draft with one empty day. It gets a short name of its own that never changes, so its ratings always find it. */
function newCruise(){
  const sid = "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  draft = {sid, title:"", name:"", start:null, from:SWAP, until:SWAP, guests:null, days:[blankDay()]};      /* the standard: cruises swap at noon on the day one ends and the next begins */
  Object.assign(S, {cur:sid, base:null, ver:0, by:"", at:null, draftVer:0, draftBy:"", draftAt:null, fb:null, ins:null, reports:null, links:null, cl:null});
  S.cruises = [...S.cruises, {sid, ship:S.ship, brand:null, name:"", title:"", start:null, from:SWAP, until:SWAP, guests:null, ports:[""], ver:0, kind:"draft", a:"", b:"9999", state:"coming", draft:true}];
  try { sessionStorage.setItem("tc-cruise", sid); } catch(e){}
  dsel = 0; history = []; section = "settings"; changed(true, "#sfTitle", true); toast("New cruise. Give it a name and its dates, then build the program.");
}
let saving = false, saveAgain = false;
async function pushDraft(){
  if (saving){ saveAgain = true; return; } saving = true;
  try { const r = await TC.api("PUT", "draft", {sid:S.cur, ship:S.ship, draft: dirty() ? draft : null, ver:S.draftVer}); S.draftVer = r.ver; S.draftBy = dirty() ? who() : ""; S.draftAt = dirty() ? Date.now() : null; }
  catch(e){ if (e.status === 409){ try { await loadWorkspace(false, true); renderMain(); } catch(x){} } else if (e.status === 401) return signedOut(); else toast("The draft could not be saved. Check the connection."); }
  saving = false; if (saveAgain){ saveAgain = false; pushDraft(); } else renderHead();
}
/* Closing the tab or switching away within a second of the last keystroke: the change is sent right then, in a way the browser finishes even while the page goes away. */
function flushDraft(){
  if (!saveT || !LIVE() || saving || !draft || !document.body.classList.contains("crewmode")) return;
  clearTimeout(saveT); saveT = null; const body = JSON.stringify({sid:S.cur, ship:S.ship, draft: dirty() ? draft : null, ver:S.draftVer});
  if (body.length > 60000){ pushDraft(); return; }      /* too large for that way of sending: the normal save runs instead */
  saving = true;
  fetch("/api/draft", {method:"PUT", credentials:"same-origin", keepalive:true, headers:{"content-type":"application/json", "x-tc":"1"}, body})
    .then(r => r.ok ? r.json() : null).then(r => { if (r && r.ver){ S.draftVer = r.ver; S.draftBy = dirty() ? who() : ""; S.draftAt = dirty() ? Date.now() : null; } }).catch(() => {})
    .then(() => { saving = false; if (saveAgain){ saveAgain = false; pushDraft(); } else if (document.body.classList.contains("crewmode")) renderHead(); });
}
document.addEventListener("visibilitychange", () => { if (document.hidden) flushDraft(); }); addEventListener("pagehide", flushDraft);
function signedOut(){ saving = false; toast("You were signed out. Please sign in again."); TC.exit(); location.hash = "#crew"; }
async function loadFeedback(){
  try { const [f, s] = await Promise.all([TC.api("GET", "feedback?sid=" + encodeURIComponent(SID())), TC.api("GET", "sailings")]); if (f.sid && f.sid !== SID()) return; S.fb = f.feedback; S.part = f.part || null; S.sailings = s.sailings; }
  catch(e){ if (e.status === 401) return signedOut(); S.fb = S.fb || []; toast("Guest feedback could not be loaded."); }
  renderHead(); if (section === "feedback") renderMain();
}
async function loadUsers(){ try { S.users = (await TC.api("GET", "users")).users; } catch(e){ S.users = []; toast(e.message); } if (section === "team") renderMain(); }
/* Every 45 seconds the workspace looks for news: a publish by a colleague, a changed draft, a new low rating.
   It asks a small question first (the pulse), which costs nothing: has the team changed something, is a rating waiting?
   Only then it loads the news. The database is paid for by the hour it is awake, and an open workspace that asked it
   every 45 seconds would keep it awake all day.
   A low rating is loaded at once, because it raises an alert. Good ratings can wait: they are loaded with the next news,
   when KPIs are opened, or after 15 minutes at the latest. */
TC.busy = () => document.body.classList.contains("crewmode") && !!(saving || saveT);
setInterval(async () => {
  if (!LIVE() || document.hidden || !document.body.classList.contains("crewmode") || saving || saveT) return;
  try {
    const p = await TC.api("GET", "pulse"), mark = String(p.s || ""), same = S.pulse === null || mark === S.pulse; S.pulse = mark;      /* the workspace notes the mark each time it loads */
    if (same && !(p.low > 0) && !(p.n > 0 && Date.now() - S.loadedAt > 15 * 60000)) return;
    const before = draft ? canon(draft) : "", was = S.cur; await loadWorkspace(false); renderHead();
    if (S.cur !== was){ toast("The cruise you had open is no longer on the list."); if (!me().sections.includes(section)) section = me().sections[0]; renderMain(null, true); return; }
    if (draft && canon(draft) !== before && section !== "feedback") renderMain(); if (section === "feedback") loadFeedback(); if (section === "insights") loadInsights(); if (section === "fraud") loadFraud(); if (section === "settings") renderMain(); }
  catch(e){ if (e.status === 401) signedOut(); }
}, 45000);

/* ---------- checks before publishing, and what changed ---------- */
function checks(p){
  const out = [], sh = TC.ship(), today = new Date(sh.y, sh.mo-1, sh.d);
  if (!p.start) out.push({t:"No first day is set, so the app runs in demo mode.", s:"settings"});
  else if (TC.dateFor(p, p.days.length - 1) < today) out.push({t:"This cruise has already ended.", s:"settings"});
  if (LIVE() && p.start){ const w = spanOf(p);
    if (w.b <= w.a) out.push({t:"This cruise would end before it starts. Check the start and end times.", s:"settings"});
    for (const c of S.cruises) if (c.sid !== S.cur && c.kind !== "draft" && c.a && c.a < w.b && w.a < c.b) out.push({t:`The dates overlap with ${c.name || c.title || "another cruise"} (${rangeText(c)}). While both run, guests see the one that started later.`, s:"settings"}); }
  p.days.forEach((d, i) => { const L = `Day ${i+1}, ${d.port || "no port"}`, seen = new Set();
    if (!d.events.length) out.push({t:`${L}: no events yet.`, d:i});
    if (d.depart && !d.aboard) out.push({t:`${L}: no all aboard time.`, d:i});
    const nv = d.events.filter(e => !e.venue).length; if (nv) out.push({t:`${L}: ${nv} ${nv === 1 ? "event has" : "events have"} no venue.`, d:i});
    for (const e of d.events){ const k = e.t + "|" + String(e.title).toLowerCase(); if (seen.has(k)) out.push({t:`${L}: "${e.title}" at ${fmt(e.t)} is listed twice.`, d:i}); seen.add(k);
      if (e.e && e.t && mins(e.e) < mins(e.t) && mins(e.e) > 360) out.push({t:`${L}: "${e.title}" ends before it starts.`, d:i}); }
  });
  return out;
}
const cityKey = d => d.city ? [d.city.lead||"", d.city.know||[], d.city.see||[], (d.city.photos||[]).map(x => x.src)] : null;
function changes(a, b){
  const out = [], n = Math.max(a.days.length, b.days.length);
  if ((a.title||"") !== (b.title||"")) out.push("Cruise name changed");
  if ((a.start||"") !== (b.start||"")) out.push("First day of the cruise changed");
  if ((a.from||"") !== (b.from||"")) out.push(`The cruise now starts at ${b.from ? fmt(b.from) : "the beginning of its first day"}`);
  if ((a.until||"") !== (b.until||"")) out.push(`The cruise now ends at ${b.until ? fmt(b.until) : "the end of its last day"}`);
  if ((a.early === true) !== (b.early === true)) out.push(b.early === true ? "Guests can see the cruise before it starts" : "Guests see the cruise only from its start");
  if ((a.name||"") !== (b.name||"")) out.push("Internal name changed (guests never see it)");
  if (TC.pulseDay(a) !== TC.pulseDay(b)) out.push(TC.pulseDay(b) ? `The mid-cruise question is asked on day ${TC.pulseDay(b)}` : "The mid-cruise question is switched off");
  for (let i = 0; i < n; i++){ const x = a.days[i], y = b.days[i], L = `Day ${i+1}`;
    if (!x){ out.push(`${L} added: ${y.port || "no port"}, ${y.events.length} events`); continue; }
    if (!y){ out.push(`${L} removed: ${x.port}`); continue; }
    const P = `${L}, ${y.port || "no port"}`;
    if (x.port !== y.port) out.push(`${L}: port ${x.port || "empty"} is now ${y.port || "empty"}`);
    for (const [k, lab] of [["arrive","arrival"],["aboard","all aboard"],["depart","departure"]]) if ((x[k]||"") !== (y[k]||"")) out.push(`${P}: ${lab} ${x[k] ? fmt(x[k]) : "empty"} is now ${y[k] ? fmt(y[k]) : "empty"}`);
    if ((x.note||"") !== (y.note||"") || (x.by||"") !== (y.by||"")) out.push(`${P}: day note changed`);
    if ((x.img||"") !== (y.img||"")) out.push(`${P}: photo changed`);
    if ((x.shipLink||"") !== (y.shipLink||"") || (x.shipAddr||"") !== (y.shipAddr||"") || (x.shipAt||"") !== (y.shipAt||"")) out.push(`${P}: ${y.shipLink || y.shipAddr ? "the ship is at " + (y.shipAddr || "a map link") : "the location of the ship is removed"}`);
    if ((x.dockNote||"") !== (y.dockNote||"") || (x.dockUntil||"") !== (y.dockUntil||"")) out.push(`${P}: ${y.dockNote ? "notice for guests on their way" + (y.dockUntil ? ", until " + fmt(y.dockUntil) : "") : "notice removed"}`);
    if (JSON.stringify(cityKey(x)) !== JSON.stringify(cityKey(y))) out.push(`${P}: ${y.city ? "city page changed" : "own city page removed"}`);
    const xm = new Map(x.events.map(e => [e.id, e])), ym = new Map(y.events.map(e => [e.id, e]));
    for (const e of y.events){ const o = xm.get(e.id);
      if (!o){ out.push(`${P}: added ${e.title || "an event"}${e.t ? " at " + fmt(e.t) : ""}`); continue; }
      const ch = []; if (o.t !== e.t) ch.push(`start ${fmt(o.t)} is now ${fmt(e.t)}`); if ((o.e||"") !== (e.e||"")) ch.push(`end is now ${e.e ? fmt(e.e) : "empty"}`); if (o.title !== e.title) ch.push("new title"); if ((o.venue||"") !== (e.venue||"")) ch.push(`venue is now ${e.venue || "empty"}`); if ((o.note||"") !== (e.note||"")) ch.push("note changed"); if (o.cat !== e.cat) ch.push("type changed");
      if (ch.length) out.push(`${P}: ${e.title || o.title}: ${ch.join(", ")}`); }
    for (const e of x.events) if (!ym.has(e.id)) out.push(`${P}: removed ${e.title}${e.t ? " at " + fmt(e.t) : ""}`);
  }
  return out;
}
const lis = (a, max) => a.slice(0, max).map(x => `<li>${esc(x)}</li>`).join("") + (a.length > max ? `<li class="more">and ${a.length - max} more</li>` : "");
function publishSheet(note){
  tidy(); const bad = validate(); if (bad){ renderMain(); toast(bad + " Fix it, then publish."); return; }
  const ch = fresh() ? [`New cruise: ${draft.days.length} ${draft.days.length === 1 ? "day" : "days"}, ${draft.days.reduce((k, d) => k + d.events.length, 0)} events`] : changes(P(), draft), warn = checks(draft), was = S.cur === S.live, after = LIVE() ? liveAfter() : "", on = !LIVE() || after === S.cur, over = !!S.now && spanOf(draft).b < S.now;
  TC.sheet("Publish", `<div>${LIVE() && S.cruises.length > 1 ? `<span class="caps">${esc(draft.name || draft.title || "New cruise")}</span>` : ""}<h2 id="dlgTitle">Publish to <em>guests?</em></h2><p class="lede">${!LIVE() ? "Guests see the new program right away."
      : on && was ? "Guests see this cruise now. Every guest phone shows the new program within a minute."
      : on && spanOf(draft).a > S.now ? "This cruise is open for guests before its start, so guests see it as soon as you publish. Every guest phone changes over within a minute."
      : on ? "With these dates this cruise is running, so guests see it as soon as you publish. Every guest phone changes over within a minute."
      : was ? (after ? `With these dates guests no longer see this cruise. They see ${esc(cruiseLabel(cruiseOf(after) || {}))} instead.` : "With these dates guests no longer see this cruise. They see the welcome page instead.")
      : over ? "This cruise is over. Guests no longer see it."
      : `Guests do not see this cruise yet${draft.start ? ". They see it from " + esc(whenText(draft.start, draft.from || "00:00")) : ""}.`}</p></div>
    ${note ? `<p class="cw-flag">${esc(note)}</p>` : ""}
    <div><span class="caps">What changes for guests (${ch.length})</span><ul class="cw-list">${lis(ch, 10) || "<li>Nothing guests can see.</li>"}</ul></div>
    ${warn.length ? `<div><span class="caps">Worth a look first (${warn.length})</span><ul class="cw-list warn">${lis(warn.map(w => w.t), 8)}</ul></div>` : `<p class="cw-ok">All checks passed.</p>`}
    <p class="err" id="err" role="alert"></p>
    <button class="btn" data-c="publishgo">${warn.length ? "Publish anyway" : "Yes, publish now"}</button><button class="btn out" data-act="close">Not yet, keep editing</button>`);
}
async function publishGo(b){
  if (b.disabled) return; b.disabled = true; b.textContent = "Publishing";
  const ch = fresh() ? ["New cruise"] : changes(P(), draft), summary = ch.length ? ch.slice(0, 3).join("; ") + (ch.length > 3 ? `; and ${ch.length - 3} more` : "") : "Published with no visible changes";
  try {
    if (LIVE()){ clearTimeout(saveT); saveT = null; draft.sid = S.cur; const r = await TC.api("PUT", "program", {program:draft, base:S.ver, summary}); await loadWorkspace(true); S.sailings = null; }
    else { TC.publish(draft); try { localStorage.removeItem(DKEY); } catch(e){} }
    TC.closeSheet(); TC.buzz([14,50,22]); renderAll(); toast(!LIVE() ? (TC.store.db ? "Published. Guests see it now." : "Published on this device.") : S.cur === S.live ? "Published. Every guest phone updates within a minute." : (cruiseOf(S.cur) || {}).state === "ended" ? "Published. This cruise is over, so guests do not see it." : `Published. Guests see this cruise ${seenFrom(cruiseOf(S.cur))}.`);
  } catch(e){
    if (e.status === 409){ const mine = draft; try { await loadWorkspace(true); } catch(x){} draft = mine; renderAll(); publishSheet(`${(e.body && e.body.by) || "A colleague"} published another version ${dayClock(e.body && e.body.at)} while you were editing. The list below now compares your draft with that version. Check it again before you publish.`); }
    else if (e.status === 401){ TC.closeSheet(); signedOut(); }
    else { b.disabled = false; b.textContent = "Try again"; TC.fail(e.message); }
  }
}

/* ---------- alerts: what the team should know right now ---------- */
function alerts(){
  const out = [], ed = me().edit;
  if (ed && dirty()) out.push({t:"There are changes guests cannot see yet.", sub:(S.draftBy ? `Last change by ${S.draftBy}, ${dayClock(S.draftAt)}. ` : "") + "Publish when the draft is right.", c:"publish", go:"Review and publish"});
  if (ed && !none()) for (const w of checks(draft)) out.push({t:w.t, c:"goto", d:w.d, s:w.s, go:"Show me"});
  const open = LIVE() ? S.open : 0; if (open) out.push({t:`${open} low ${open === 1 ? "rating needs" : "ratings need"} follow up.`, sub:"A guest gave 1 or 2 stars, or a low answer to the mid-cruise question, and nobody has marked it as handled.", c:S.cur === (S.live || S.near) ? "nav" : "golive", s:"feedback", go:"Open " + FB()});
  if (LIVE() && S.openFraud && TC.role !== "ship" && me().sections.includes("fraud")) out.push({t:`${S.openFraud} ${S.openFraud === 1 ? "rating needs" : "ratings need"} a fraud check.`, sub:"It came from a crew phone, or from a phone that sent too many surveys. It counts in the numbers until you decide.", c:"nav", s:"fraud", go:"Open FraudProt"});
  return out;
}
const ACT = {ai_key:"changed the Claude API key", survey_link:"changed a survey link", brand:"changed the client brand", cruise_ship:"moved a cruise to another ship", ship:"changed the ships", crew_code:"signed out every crew phone", ai_eo:"read an Event Order with the AI", cruise_removed:"took a cruise off the list", times:"changed when guests see a cruise", report:"issued an official report", ai_city:"asked the AI for a city page", published:"published the program", user_added:"added a person", user_changed:"changed an access level", user_removed:"removed access", password_reset:"made a new sign in code", followup:"handled a low rating", setup:"set up the workspace"};
function alertSheet(){
  const a = alerts(), log = S.activity.slice(0, 12);
  TC.sheet("Alerts", `<div><h2 id="dlgTitle">${a.length ? `Needs <em>attention</em>` : `All <em>clear</em>`}</h2><p class="lede">${a.length ? "Nothing here reaches guests by itself. You decide." : "Nothing needs you right now."}</p></div>
    ${a.length ? `<ul class="cw-alerts">${a.map(x => `<li><div><b>${esc(x.t)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</div><button class="cw-link" data-c="${x.c}" ${x.s ? `data-s="${x.s}"` : ""} ${x.d !== undefined ? `data-d="${x.d}"` : ""} data-close="1">${x.go}</button></li>`).join("")}</ul>` : ""}
    ${LIVE() ? `<div><span class="caps">Latest activity</span>${log.length ? `<ul class="cw-log">${log.map(l => `<li><span><b>${esc(l.actor || "Someone")}</b> ${ACT[l.kind] || esc(l.kind)}${S.ships.length > 1 && l.ship ? `, ${esc(shipOf(l.ship))}` : ""}${l.detail ? `<small>${esc(l.detail)}</small>` : ""}</span><time>${esc(dayClock(l.at))}</time></li>`).join("")}</ul>` : `<p class="cw-hint">Nothing yet. Publishes and team changes show up here.</p>`}</div>` : ""}
    <button class="btn out" data-act="close">Close</button>`);
}
function acctSheet(){
  const u = TC.store.user;
  TC.sheet("Account", u ? `<div><h2 id="dlgTitle">${esc(u.name)}</h2><p class="lede">${u.master ? "Master admin" : esc(me().label)} access</p></div>
      <dl class="kv"><div><dt class="caps">Signed in as</dt><dd>${esc(u.email)}</dd></div></dl>
      <button class="btn" data-c="chpass">Change my password</button><button class="btn out" data-c="signout">Sign out</button>`
    : `<div><h2 id="dlgTitle">Preview <em>mode</em></h2><p class="lede">${esc(me().label)} access, opened with a demo PIN. On the live site every person signs in with their own email and password.</p></div><button class="btn out" data-c="exit" data-close="1">Leave the workspace</button>`);
}

/* ---------- the team: who can sign in, and at which level ---------- */
function codeSheet(name, email, code, fresh){
  const text = `Transcend team sign in\nPage: ${appUrl()}#crew\nEmail: ${email}\nCode: ${code}\nThe code works once. You then choose your own password.`;
  TC.sheet("Team", `<div><h2 id="dlgTitle">Code for <em>${esc(name)}</em></h2><p class="lede">${fresh ? "The login is ready." : "The old password no longer works."} Give ${esc(name)} this code. It works for one sign in, then ${esc(name)} chooses a password.</p></div>
    <p class="cw-code" aria-label="Sign in code">${esc(code)}</p>
    <dl class="kv"><div><dt class="caps">Email</dt><dd>${esc(email)}</dd></div><div><dt class="caps">Sign in page</dt><dd>${esc(appUrl().replace(/^https?:\/\//, ""))}#crew</dd></div></dl>
    <button class="btn" data-c="copy" data-v="${esc(text)}" data-ok="Copied. Paste it into a message.">Copy the sign in details</button><p class="hint c">This code is shown only now. If it gets lost, make a new one with New code.</p>`);
}
/* Each ship has a crew of its own. The ship team works on one ship and sees nothing of the others, the office has the whole fleet. */
const crewOf = u => (u.role === "ship" ? (u.ships || [])[0] || "connect" : "");
/* Moving someone to another ship changes what they can see, so it is asked first. */
function uShipSheet(el){
  const id = el.closest("tr").dataset.id, u = (S.users || []).find(x => x.id === id), to = el.value; if (!u) return; el.value = crewOf(u); if (to === crewOf(u)) return;
  TC.sheet("Ship", `<div><h2 id="dlgTitle">Move ${esc(u.name)} to <em>${esc(shipOf(to))}?</em></h2><p class="lede">From then on ${esc(u.name)} sees only ${esc(shipOf(to))}, and nothing of ${esc(shipOf(crewOf(u)))} any more.</p></div>
    <p class="err" id="err" role="alert"></p><button class="btn" data-c="ushipgo" data-id="${esc(id)}" data-v="${esc(to)}">Yes, move to ${esc(shipOf(to))}</button><button class="btn out" data-act="close">No, keep on ${esc(shipOf(crewOf(u)))}</button>`);
}
async function uShipGo(b){
  if (b.disabled) return; b.disabled = true; const u = (S.users || []).find(x => x.id === b.dataset.id);
  try { S.users = (await TC.api("PATCH", "users/" + b.dataset.id, {ships:[b.dataset.v]})).users; TC.closeSheet(); renderMain(); toast(`${u ? u.name : "This person"} works on ${shipOf(b.dataset.v)} now.`); }
  catch(e){ if (e.status === 401){ TC.closeSheet(); return signedOut(); } b.disabled = false; TC.fail(e.message); }
}
function peopleHTML(){
  if (!S.users){ loadUsers(); return `<p class="cw-hint">Loading the team</p>`; }
  const mine = TC.store.user && TC.store.user.id, iAmMaster = isMaster(), opt = r => Object.entries(ROLES).filter(([k]) => k !== "admin" || iAmMaster || r === "admin").map(([k, v]) => `<option value="${k}" ${k === r ? "selected" : ""}>${v.label}</option>`).join("");
  const many = S.ships.length > 1, head = (t, sub) => `<tr class="grp"><th colspan="5">${t}<small>${sub}</small></th></tr>`, line = u => `<tr data-id="${esc(u.id)}" class="${u.active ? "" : "off"}">
      <th>${esc(u.name)}${u.id === mine ? " (you)" : ""}<small>${esc(u.email)}</small></th>
      <td>${u.master ? `<span class="mst">Master admin</span>` : `<select class="in" data-u="role" aria-label="Access level for ${esc(u.name)}" ${u.id === mine || !u.active || (u.role === "admin" && !iAmMaster) ? "disabled" : ""}>${opt(u.role)}</select>`}</td>
      <td data-l="Ship">${u.role !== "ship" ? "Whole fleet" : many ? `<select class="in" data-u="ship" aria-label="Ship of ${esc(u.name)}" ${u.active ? "" : "disabled"}>${S.ships.map(x => `<option value="${esc(x.id)}" ${x.id === crewOf(u) ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : esc(shipOf(crewOf(u)))}</td>
      <td>${!u.active ? "Access removed" : u.mustChange ? "Has a code, not signed in yet" : u.lastLogin ? "Last sign in " + esc(dayClock(u.lastLogin)) : "Active"}</td>
      <td class="r">${u.id === mine || u.master || (u.role === "admin" && !iAmMaster) ? "" : u.active ? `<button class="cw-link" data-c="ureset">New code</button><button class="cw-link red" data-c="uoff">Remove access</button>` : `<button class="cw-link" data-c="uon">Give access back</button>`}</td></tr>`;
  const office = S.users.filter(u => u.role !== "ship");
  return `<table class="mx people"><thead><tr><th>Person</th><th>Access level</th><th>Ship</th><th>Status</th><th><span class="vh">Actions</span></th></tr></thead><tbody>
    ${S.ships.map(x => { const l = S.users.filter(u => u.role === "ship" && crewOf(u) === x.id); return head(esc(x.name), "Sees only this ship") + (l.map(line).join("") || `<tr class="none"><td colspan="5">No one yet.</td></tr>`); }).join("")}
    ${head("Office", "Sees the whole fleet")}${office.map(line).join("")}</tbody></table>
    <h2 class="h2">Add a <em>person</em></h2><p class="body">You get a one-time code to hand over. The person signs in with it and then chooses a password.</p>
    <div class="pg-form add${S.ships.length > 1 ? " four" : ""}"><div class="field"><label class="caps" for="uName">Name</label><input id="uName" autocomplete="off"></div><div class="field"><label class="caps" for="uEmail">Email</label><input id="uEmail" type="email" autocomplete="off"></div>
      <div class="field"><label class="caps" for="uRole">Access level</label><select id="uRole">${opt("ship")}</select></div>
      ${S.ships.length > 1 ? `<div class="field"><label class="caps" for="uShip">Ship</label><select id="uShip">${S.ships.map(x => `<option value="${esc(x.id)}" ${x.id === S.ship ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>` : ""}</div>
    <div class="acts"><button class="cw-btn" data-c="uadd">Add this person</button></div>`;
}
async function userAction(b, c){
  const tr = b.closest("tr"), id = tr && tr.dataset.id, u = id && S.users.find(x => x.id === id);
  try {
    if (c === "uadd"){ const name = $("#uName").value.trim(), email = $("#uEmail").value.trim(); if (!name || !email){ toast("Type the name and the email first."); return; } const us = $("#uShip"), ships = $("#uRole").value === "ship" && us ? [us.value] : undefined; if (!sure(b, "Click again to add " + name.split(" ")[0])) return; const r = await TC.api("POST", "users", {name, email, role:$("#uRole").value, ...(ships ? {ships} : {})}); S.users = r.users; renderMain(); for (const f of ["#uName", "#uEmail"]){ const el = $(f); if (el) el.value = ""; } codeSheet(name, r.email, r.code, true); }
    else if (c === "ureset"){ if (!sure(b, "Click again for a new code")) return; const r = await TC.api("PATCH", "users/" + id, {reset:true}); S.users = r.users; renderMain(); codeSheet(u.name, u.email, r.code, false); }
    else if (c === "uoff"){ if (!sure(b, "Click again to remove")) return; S.users = (await TC.api("PATCH", "users/" + id, {active:false})).users; renderMain(); toast(`${u.name} can no longer sign in.`); }
    else if (c === "uon"){ if (!sure(b, "Click again to give access back")) return; S.users = (await TC.api("PATCH", "users/" + id, {active:true})).users; renderMain(); toast(`${u.name} can sign in again.`); }
  } catch(e){ if (e.status === 401) return signedOut(); toast(e.message); }
}
/* Nothing is removed or changed by one click. The first click turns the button into a question, the second click within
   five seconds does it. The count starts over if the button shows its usual words again or another button was asked. */
let armed = null;
function disarm(){ if (!armed) return; clearTimeout(armed.t); const a = armed; armed = null; if (a.el.isConnected && a.el.textContent === a.label){ a.el.textContent = a.was; a.b.classList.remove("sure"); } }
function sure(b, label, el){
  el = el || b;                                   /* the part of the button that carries its words */
  if (armed && armed.b === b && el.textContent === label){ disarm(); return true; }
  disarm(); const was = el.textContent; el.textContent = label; b.classList.add("sure");
  armed = {b, el, label, was, t:setTimeout(disarm, 5000)};
  return false;
}
/* ---------- the brand of the client: one cruise wears the logo and the colors of whoever chartered it. Only the admin changes it.
   The logo is made ready here, on this computer: the background comes off, the empty edge is cut, and the colors are measured
   (site/brand.js). The AI may suggest more. Whatever is chosen, every color is made readable before anyone sees it.
   Nothing changes for guests until the button at the end, and that one asks twice. ---------- */
const BR = {edit:null, busy:""};
const LOOKJS = () => (window.TC_LOOK ? Promise.resolve() : lib("brand.js"));
const isAdmin = () => TC.role === "admin";
const isMaster = () => isAdmin() && !!(TC.store.user && TC.store.user.master);

/* ---------- the Claude API key: one key powers every AI feature of the app. Every admin sees whether there is one.
   Only the master admin enters, tests, replaces or removes it, and each time types the own password again.
   The key is never shown again after it is saved: only its last four characters come back from the server. ---------- */
const KEYUSE = "the assistant, city pages, the Event Order import, guest lists, the ship location and FraudProt";
function aiKeyHTML(){
  if (!isAdmin() || !LIVE()) return "";
  if (!S.aikey){ loadAiKey(); return `<h2 class="h2">The <em>AI key</em></h2><p class="cw-hint">Loading</p>`; }
  const k = S.aikey, m = isMaster(), dots = "\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 ";
  const state = !k.set ? `<span class="kst off">No key saved</span>` : !k.readable ? `<span class="kst bad">Saved, but it cannot be opened. Enter it again.</span>` : `<span class="kst ok">Active</span>`;
  const runs = k.via === "vault" ? "Every AI feature runs on this key." : k.via ? "No key is entered here. The AI runs on the backup in the Netlify settings for now." : "The AI is switched off until a key is saved.";
  const has = (k.spare || []).length > 0, bk = !k.set ? (has ? "On. It runs the AI until a key is entered here." : "Nothing is stored in the Netlify settings.") : k.backup ? (has ? "On. If this key stops working, the AI carries on with the key in the Netlify settings." : "On, but nothing is stored in the Netlify settings.") : "Off. The AI runs on this key only. If this key stops, the AI stops.";
  return `<h2 class="h2">The <em>AI key</em></h2><p class="body">One Claude API key powers every AI feature of this app: ${KEYUSE}. It is billed to the Claude account the key belongs to.</p>
    <div class="keycard"><div class="keytop"><span class="caps">Claude API key</span>${state}</div>
      <p class="keyval">${k.set ? `sk-ant-${dots}<b>${esc(k.hint)}</b>` : "Not entered yet"}</p>
      <dl class="kv">${k.set ? `<div><dt class="caps">Saved by</dt><dd>${esc(k.by)}, ${esc(dayClock(k.at))}</dd></div><div><dt class="caps">Last checked with Claude</dt><dd>${k.checked ? esc(dayClock(k.checked)) : "Not yet"}</dd></div>` : ""}<div><dt class="caps">In use now</dt><dd>${runs}</dd></div><div><dt class="caps">Backup</dt><dd>${bk}</dd></div></dl>
      <p class="keysafe">Stored encrypted. Never shown again, never sent to a browser, never in a report or a log.</p>
      ${m ? `<div class="acts"><button class="cw-btn" data-c="keyset">${k.set ? "Replace the key" : "Enter the key"}</button>${k.set ? `<button class="cw-btn out" data-c="keytest">Test it now</button><button class="cw-btn out" data-c="key${k.backup ? "bkoff" : "bkon"}">Switch the backup ${k.backup ? "off" : "on"}</button><button class="cw-link red" data-c="keyrm">Remove the key</button>` : ""}</div>` : `<p class="cw-hint">Only the master admin can enter or change this key.</p>`}</div>`;
}
async function loadAiKey(){ try { S.aikey = await TC.api("GET", "aikey"); } catch(e){ S.aikey = {set:false, master:isMaster(), via:""}; if (e.status !== 403) toast(e.message); } if (section === "team") renderMain(); }
function keySheet(what){
  const k = S.aikey || {}, T = {set:[k.set ? `Replace the <em>key?</em>` : `Enter the <em>key</em>`, k.set ? "The new key takes over at once. The old one is no longer used here." : "Copy it from the Claude Console and paste it here. It is checked with Claude before it is saved.", k.set ? "Yes, replace the key" : "Check and save the key"],
    test:[`Test the <em>key</em>`, "Claude is asked whether it still accepts this key. The test costs nothing.", "Test it now"], bkoff:[`Switch the backup <em>off?</em>`, "From then on the AI runs on the key entered here and on nothing else. The key in the Netlify settings is no longer used. If the key here stops working or runs out of credit, the AI stops until it is fixed.", "Yes, switch the backup off"],
    bkon:[`Switch the backup <em>on?</em>`, "If the key entered here stops working, the AI carries on with the key in the Netlify settings.", "Yes, switch the backup on"],
    rm:[`Remove the <em>key?</em>`, "Every AI feature of the app stops using it at once, and the backup is switched on again. You can enter a key again at any time.", "Yes, remove the key"]}[what];
  TC.sheet("Claude API key", `<div><h2 id="dlgTitle">${T[0]}</h2><p class="lede">${T[1]}</p></div>
    ${what === "set" ? `<div class="field"><label class="caps" for="keyNew">Claude API key</label><input id="keyNew" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-"></div>` : ""}
    <div class="field"><label class="caps" for="keyPass">Your password, to confirm it is you</label><input id="keyPass" type="password" autocomplete="current-password"></div>
    <p class="err" id="err" role="alert"></p><button class="btn" data-c="keygo" data-v="${what}">${T[2]}</button><button class="btn out" data-act="close">${what === "test" ? "Close" : "No, leave it as it is"}</button>`);
}
async function keyGo(b){
  if (b.disabled) return; const what = b.dataset.v, key = what === "set" ? document.getElementById("keyNew").value.trim() : "", password = document.getElementById("keyPass").value;
  if (what === "set" && !key) return TC.fail("Paste the key first."); if (!password) return TC.fail("Type your password.");
  if (what !== "test" && !sure(b, what === "rm" ? "Click again to remove it" : what === "set" ? "Click again to save it" : "Click again to confirm")) return;
  b.disabled = true; const was = b.textContent; b.textContent = "One moment";
  try { const r = await TC.api(what === "set" ? "PUT" : what === "rm" ? "DELETE" : what === "test" ? "POST" : "PATCH", "aikey", {password, ...(key ? {key} : {}), ...(what === "bkoff" ? {backup:false} : what === "bkon" ? {backup:true} : {})}); S.aikey = r; S.ai = !!r.via; TC.closeSheet(); renderMain();
    toast(what === "set" ? "The key is saved. Claude accepted it." : what === "rm" ? "The key is removed." : what === "bkoff" ? "The backup is off. The AI runs on this key only." : what === "bkon" ? "The backup is on." : r.test === "ok" ? "The key works. Claude accepted it." : r.test === "refused" ? "Claude refused this key. Replace it." : "Claude could not be reached. Try again in a minute."); }
  catch(e){ if (e.status === 401){ TC.closeSheet(); return signedOut(); } b.disabled = false; b.textContent = was; TC.fail(e.message); }
}
const brandOf = () => { const c = cruiseOf(S.cur); return (c && c.brand) || null; };
const HEADN = {accent:"Light color", white:"White", main:"Dark color"};
/* A small picture of what guests get: the sign in page and a day, with the first real day of this cruise. */
function phonesHTML(b){
  const hb = !b ? "" : b.head === "main" ? b.main : b.head === "white" ? "#FFFFFF" : b.accent, src = b.url || (b.logo ? "/brand/" + b.logo + ".png" : ""), n = Math.max(0, [x => x.port && x.aboard, x => x.port].map(t => draft.days.findIndex(t)).find(i => i >= 0) ?? 0), d = draft.days[n] || {}, on = draft.start ? new Date(Date.parse(draft.start + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10) : "", ev = (d.events || []).filter(e => e.title && e.t).slice(0, 3);
  const long = src && b.w / b.h >= 2.2, st = `--navy:${b.main};--butter:${b.accent};--em:${b.em};--hb:${hb};--hi:${b.head === "main" ? "#FFFFFF" : b.main}`;
  const bar = `<div class="bp-bar">${src ? `<img src="${esc(src)}" alt="">` : `<img src="img/logo.png" alt=""${b.head === "main" ? ` style="filter:brightness(0) invert(1)"` : ""}>`}</div>`;
  return `<div class="bp" style="${st}" aria-label="How it looks on a phone">
    <figure><div class="bp-s">${bar}<div class="bp-h">${b.name && !long ? `<small>${esc(b.name)}</small>` : ""}<b>Welcome <em>on board</em></b><p>${esc(b.hello || "Your daily program, itinerary and journey details, all in one place. Simply enter your stateroom number and name.")}</p></div><div class="bp-f"><span>Stateroom number</span><i></i><span>Your name</span><i></i><u>Continue</u></div></div><figcaption>Sign in</figcaption></figure>
    <figure><div class="bp-s">${bar}<div class="bp-t"><small>${esc(on ? dayText(on, {weekday:"long", month:"long", day:"numeric"}) : "Day " + (n + 1))}</small><b>${esc(d.port || "Your day")} <em>today</em></b></div><div class="bp-b"><small>${d.aboard ? "All aboard" : "Today"}</small><b>${esc(d.aboard ? fmt(d.aboard) : "On board")}</b></div>
      <ul>${(ev.length ? ev : [{t:"09:00", title:"Breakfast"}, {t:"18:30", title:"Dinner"}]).map(e => `<li><span>${esc(fmt(e.t))}</span><b>${esc(e.title)}</b></li>`).join("")}</ul></div><figcaption>A day</figcaption></figure></div>`;
}
function brandHTML(){
  const c = cruiseOf(S.cur), b = brandOf(), e = BR.edit, head = `<h2 class="h2" id="brTop">Client <em>brand</em></h2>`;
  if (!isAdmin()) return `${head}<p class="body">${b ? `Guests of this cruise see the brand of ${esc(b.name || "the client")}. ` : "This cruise has the Transcend look. "}Only the admin can change it.</p>${b ? phonesHTML(b) : ""}`;
  if (!e) return `${head}<p class="body">${b ? `Guests of this cruise see the brand of ${esc(b.name || "the client")}${b.quiet ? ", after they have signed in" : ""}. The workspace and every other cruise keep the Transcend look.` : "Guests see this cruise in the Transcend look. Add the logo of the client, and the colors of the app are made from it. Only this cruise changes."}</p>
    ${b ? phonesHTML(b) : ""}<div class="acts"><button class="cw-btn${b ? " out" : ""}" data-c="bropen">${b ? "Change the brand" : "Add a client brand"}</button>${b ? `<button class="cw-btn out" data-c="broff">Back to the Transcend look</button>` : ""}</div>`;
  const opt = (k, v, t) => `<button type="button" class="gp-chip" data-c="brset" data-k="${k}" data-v="${v}" aria-pressed="${String(e[k] || "") === String(v)}">${t}</button>`;
  return `${head}<p class="body">Start with the logo. The colors come from it. Change anything you like, and look at the two phones: this is what guests get.</p>
    <div class="br"><div class="br-l">
      <div class="field"><span class="caps">Logo</span><div class="br-logo" style="background:${e.head === "main" ? e.main : e.head === "white" ? "#FFFFFF" : e.accent}">${e.url ? `<img src="${esc(e.url)}" alt="The logo of the client">` : `<span style="color:${e.head === "main" ? "#FFFFFF" : e.main}">No logo yet</span>`}</div>
        <div class="acts"><button class="cw-btn${e.url ? " out" : ""}" data-c="brpick" ${BR.busy ? "disabled" : ""}>${BR.busy === "logo" ? "Reading the logo" : e.url ? "Choose another logo" : "Choose the logo"}</button>${e.url ? `<button class="cw-link" data-c="brnologo">Remove the logo</button>` : ""}<input type="file" id="brFile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></div>
        ${e.boxed ? `<div class="gp-chips">${opt("bg", "", "Without its background")}${opt("bg", "keep", "With its background")}</div>` : ""}<small>PNG, SVG, JPG or WebP. The sharpest one you have.</small>${e.err ? `<p class="err" role="alert">${esc(e.err)}</p>` : ""}</div>
      ${e.pals.length ? `<div class="field"><span class="caps">Colors from the logo</span><div class="br-pals">${e.pals.map((p, i) => `<button type="button" data-c="brpal" data-i="${i}" aria-pressed="${p.main === e.main && p.accent === e.accent}"><i style="background:linear-gradient(90deg,${p.main} 50%,${p.accent} 50%)"></i><span>${esc(p.name)}${p.ai ? `<small>AI</small>` : ""}</span></button>`).join("")}</div>${BR.busy === "ai" ? `<small role="status">The AI is looking at the logo for more.</small>` : ""}</div>` : ""}
      <div class="br-two"><div class="field"><label class="caps" for="brMain">Dark color</label><input type="color" id="brMain" data-br="main" value="${esc(e.main.toLowerCase())}"><small>Titles, text and buttons. ${esc(e.main)}</small></div>
      <div class="field"><label class="caps" for="brAccent">Light color</label><input type="color" id="brAccent" data-br="accent" value="${esc(e.accent.toLowerCase())}"><small>The header and highlights. ${esc(e.accent)}</small></div></div>${e.fixed ? `<p class="cw-hint" role="status">${esc(e.fixed)}</p>` : ""}
      <div class="field"><span class="caps">The logo stands on</span><div class="gp-chips">${["accent", "white", "main"].map(h => opt("head", h, HEADN[h])).join("")}</div>${e.url && e.cols.length && window.TC_LOOK && window.TC_LOOK.seen(e.cols, window.TC_LOOK.headBg(e, e.head)) < .5 ? `<small class="warn">Parts of the logo are hard to see on this color.</small>` : ""}</div>
      <div class="field"><label class="caps" for="brName">Client name</label><input id="brName" data-br="name" maxlength="60" value="${esc(e.name || "")}"><small>Under the app icon on the phone, and above the welcome when the logo is only a symbol.</small></div>
      <div class="field"><label class="caps" for="brHello">Welcome line</label><textarea id="brHello" data-br="hello" maxlength="160" rows="2">${esc(e.hello || "")}</textarea><small>On the sign in page. Empty means our standard line.</small></div>
      <div class="field"><span class="caps">Who sees the brand</span><div class="gp-chips">${opt("quiet", "", "Everyone with the link")}${opt("quiet", "1", "Only signed in guests")}</div><small>The second one keeps the name of the client private until a guest has signed in.</small></div>
    </div><div class="br-r" id="brPhones">${phonesHTML(e)}</div></div>
    <div class="acts"><button class="cw-btn" data-c="brsave" ${BR.busy && BR.busy !== "ai" ? "disabled" : ""}>${BR.busy === "save" ? "Saving" : "Show this brand to guests"}</button><button class="cw-btn out" data-c="brcancel">Cancel</button></div>
    <p class="cw-hint">${S.cur === S.live ? "Guests see this cruise now. Their phones change within a minute." : "Guests see it as soon as this cruise opens for them."}</p>`;
}
const brDraw = () => { if (section === "settings") renderMain(); };
/* ---- the picture ---- */
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const picture = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("This file is not a picture the app can read. Choose a PNG, SVG, JPG or WebP.")); i.src = src; });
async function openPicture(f){
  let blob = f; const svg = /svg/.test(f.type) || /\.svg$/i.test(f.name || "");
  if (svg){      /* an SVG without a size of its own is drawn tiny or not at all: it gets the size of its drawing */
    const doc = new DOMParser().parseFromString(await f.text(), "image/svg+xml"), r = doc.documentElement; if (!r || r.nodeName.toLowerCase() !== "svg") throw new Error("This SVG could not be read. Save the logo as a PNG and try again.");
    const v = (r.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number), w = v.length === 4 && v[2] > 0 ? v[2] : parseFloat(r.getAttribute("width")) || 300, h = v.length === 4 && v[3] > 0 ? v[3] : parseFloat(r.getAttribute("height")) || 150, k = 1200 / Math.max(w, h);
    if (v.length !== 4) r.setAttribute("viewBox", `0 0 ${w} ${h}`); r.setAttribute("width", w * k); r.setAttribute("height", h * k); blob = new Blob([new XMLSerializer().serializeToString(doc)], {type:"image/svg+xml"});
  }
  const u = URL.createObjectURL(blob); try { const i = await picture(u), w = i.naturalWidth, h = i.naturalHeight; if (!w || !h) throw new Error("This picture has no size. Save the logo as a PNG and try again."); const k = Math.min(1, 1200 / Math.max(w, h)), c = canvas(w * k, h * k), x = c.getContext("2d", {willReadFrequently:true}); x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(u); }
}
/* The plain color a logo was saved on, or null: all around the edge it is one color, and nothing is see-through. */
function plainEdge(c){
  const w = c.width, h = c.height, p = c.getContext("2d").getImageData(0, 0, w, h).data, at = (x, y) => { const i = (y * w + x) * 4; return [p[i], p[i+1], p[i+2], p[i+3]]; }, l = [];
  for (let i = 0; i < 60; i++){ const x = Math.round((w - 1) * i / 59), y = Math.round((h - 1) * i / 59); l.push(at(x, 0), at(x, h - 1), at(0, y), at(w - 1, y)); }
  if (l.some(v => v[3] < 250)) return null; const m = [0, 1, 2].map(k => l.map(v => v[k]).sort((a, b) => a - b)[l.length >> 1]);
  return l.filter(v => Math.hypot(v[0] - m[0], v[1] - m[1], v[2] - m[2]) < 22).length > l.length * .94 ? m : null;
}
/* Takes that color away. From the edge inwards first. If what is left is a drawing or letters, the holes in the letters go too;
   if it is a full block (white words on a blue field), the inside stays. The edges are mixed again, so there is no pale line around the logo. */
function cutOut(src, bg){
  const w = src.width, h = src.height, c = canvas(w, h), x = c.getContext("2d"), im = src.getContext("2d").getImageData(0, 0, w, h), p = im.data, n = w * h, far = new Float32Array(n), out = new Uint8Array(n), q = new Int32Array(n); let a = 0, b = 0;
  for (let i = 0; i < n; i++) far[i] = Math.hypot(p[i*4] - bg[0], p[i*4+1] - bg[1], p[i*4+2] - bg[2]);
  const put = i => { if (!out[i] && far[i] < 24){ out[i] = 1; q[b++] = i; } };
  for (let i = 0; i < w; i++){ put(i); put((h - 1) * w + i); } for (let i = 0; i < h; i++){ put(i * w); put(i * w + w - 1); }
  while (a < b){ const i = q[a++], X = i % w; if (X) put(i - 1); if (X < w - 1) put(i + 1); if (i >= w) put(i - w); if (i < n - w) put(i + w); }
  let x0 = w, x1 = 0, y0 = h, y1 = 0, k = 0; for (let i = 0; i < n; i++) if (!out[i]){ const X = i % w, Y = (i - X) / w; k++; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
  if (k && k / ((x1 - x0 + 1) * (y1 - y0 + 1)) < .74) for (let i = 0; i < n; i++) if (far[i] < 24) out[i] = 1;
  for (let i = 0; i < n; i++){ if (out[i]){ p[i*4+3] = 0; continue; } const X = i % w, Y = (i - X) / w; let edge = false, top = far[i];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++){ const u = X + dx, v = Y + dy; if (u < 0 || v < 0 || u >= w || v >= h) continue; const j = v * w + u; if (out[j]) edge = true; if (far[j] > top) top = far[j]; }
    if (edge && far[i] < top){ const al = Math.max(.02, far[i] / top); for (let m = 0; m < 3; m++) p[i*4+m] = Math.max(0, Math.min(255, (p[i*4+m] - (1 - al) * bg[m]) / al)); p[i*4+3] = Math.round(255 * al); } }
  x.putImageData(im, 0, 0); return c;
}
/* Cut to what can be seen, not larger than a phone needs, and measured: how full the picture is, and which colors it has. */
function finish(src){
  const w = src.width, h = src.height, p = src.getContext("2d").getImageData(0, 0, w, h).data; let x0 = w, x1 = -1, y0 = h, y1 = -1, k = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > 12){ k++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error("This picture is empty. Choose another file."); const W = x1 - x0 + 1, H = y1 - y0 + 1; let z = Math.min(1, 900 / W, 500 / H), c, url;
  for (;;){ c = canvas(W * z, H * z); const x = c.getContext("2d", {willReadFrequently:true}); x.imageSmoothingQuality = "high"; x.drawImage(src, x0, y0, W, H, 0, 0, c.width, c.height); url = c.toDataURL("image/png"); if (url.length < 1000000 || z < .15) break; z *= .8; }
  const s = canvas(Math.min(160, c.width), Math.min(160, c.width) * c.height / c.width), sx = s.getContext("2d", {willReadFrequently:true}); sx.drawImage(c, 0, 0, s.width, s.height);
  return {url, w:Math.max(8, c.width), h:Math.max(8, c.height), solid:k / (W * H) > .74, cols:window.TC_LOOK.extract(sx.getImageData(0, 0, s.width, s.height).data)};
}
const b64 = u => String(u).split(",")[1] || "";
async function brandLogo(f, again){
  const e = BR.edit; if (!e || BR.busy === "logo") return; BR.busy = "logo"; e.err = ""; brDraw();
  try {
    await LOOKJS(); if (f && f.size > 12e6) throw new Error("This file is larger than 12 MB. Choose a smaller one.");
    if (!again){ BR.raw = await openPicture(f); BR.edge = plainEdge(BR.raw); e.bg = ""; }
    const r = finish(BR.edge && e.bg !== "keep" ? cutOut(BR.raw, BR.edge) : BR.raw); if (BR.edit !== e) return;
    Object.assign(e, {url:r.url, w:r.w, h:r.h, solid:r.solid, cols:r.cols, boxed:!!BR.edge, logo:"", dirty:true, fixed:""});
    /* A logo that came on a field of color (white words on red): that color is the brand, also when the field is taken away. */
    const L = window.TC_LOOK, bg = BR.edge && L.lch("#" + BR.edge.map(v => Math.round(v).toString(16).padStart(2, "0")).join(""));
    if (!again){ e.pals = L.palettes(bg && bg.C > .045 ? finish(BR.raw).cols : r.cols); if (e.pals[0]) wear(e, e.pals[0]); } e.head = window.TC_LOOK.head(e.cols, e);
    BR.busy = ""; brDraw(); if (!again && S.ai) brandAi(e);
  } catch(x){ BR.busy = ""; e.err = (x && x.message) || "The logo could not be read."; brDraw(); }
}
/* The AI gets a small copy of the logo on a background it can be seen on. It only adds suggestions, it never changes what was chosen. */
async function brandAi(e){
  BR.busy = "ai"; brDraw(); let add = [];
  try { const i = await picture(e.url), L = window.TC_LOOK, bg = L.seen(e.cols, "#FFFFFF") >= .6 ? "#FFFFFF" : "#3A3F47", k = Math.min(1, 480 / Math.max(e.w, e.h)), c = canvas(e.w * k + 40, e.h * k + 40), x = c.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 20, 20, e.w * k, e.h * k);
    add = (await TC.api("POST", "brand/colors", {data:b64(c.toDataURL("image/png")), colors:e.cols.map(z => z.hex)})).palettes || []; } catch(x){ if (x && x.status === 401) return signedOut(); }
  if (BR.busy === "ai") BR.busy = ""; if (BR.edit !== e) return; e.pals = [...e.pals, ...add.filter(p => !e.pals.some(o => o.main === p.main && o.accent === p.accent)).map(p => ({...p, ai:true}))].slice(0, 7); brDraw();
}
const wear = (e, p) => { Object.assign(e, {main:p.main, accent:p.accent, em:p.em, fixed:"", dirty:true}); };
async function brandOpen(){
  try { await LOOKJS(); } catch(x){ return toast("The colors could not be loaded. Check the connection."); }
  const b = brandOf(), e = BR.edit = {main:"#081A3D", accent:"#F8E092", em:"#75613F", head:"accent", pals:[], cols:[], ...clone(b || {}), quiet:b && b.quiet ? "1" : "", url:b && b.logo ? "/brand/" + b.logo + ".png" : ""}; BR.raw = null; BR.edge = null;
  if (!b && e.main === "#081A3D") e.em = window.TC_LOOK.safe(e).em; brDraw(); const t = $("#brTop"); if (t) t.scrollIntoView({block:"start"});
  if (e.url) try { const i = await picture(e.url), c = canvas(160, 160 * e.h / e.w), x = c.getContext("2d", {willReadFrequently:true}); x.drawImage(i, 0, 0, c.width, c.height); if (BR.edit !== e) return; e.cols = window.TC_LOOK.extract(x.getImageData(0, 0, c.width, c.height).data); e.pals = [{name:"Now", main:e.main, accent:e.accent, em:e.em}, ...window.TC_LOOK.palettes(e.cols).filter(p => p.main !== e.main || p.accent !== e.accent)]; brDraw(); } catch(x){}
}
/* The icon for the home screen: the logo in the middle of a square in the color of the header. */
async function iconOf(e){ const i = await picture(e.url), c = canvas(512, 512), x = c.getContext("2d"), k = Math.min(384 / e.w, 384 / e.h); x.fillStyle = window.TC_LOOK.headBg(e, e.head); x.fillRect(0, 0, 512, 512); x.imageSmoothingQuality = "high"; x.drawImage(i, 256 - e.w * k / 2, 256 - e.h * k / 2, e.w * k, e.h * k); return c.toDataURL("image/png"); }
async function putBrand(b){
  if (saveT || (S.draftVer === 0 && (cruiseOf(S.cur) || {}).kind === "draft")){ clearTimeout(saveT); saveT = null; await pushDraft(); }
  await TC.api("PUT", "cruises/" + encodeURIComponent(S.cur) + "/brand", {brand:b}); BR.edit = null; BR.raw = null; await loadWorkspace(false, true); renderAll();
}
async function brandSave(b){
  const e = BR.edit; if (!e || (BR.busy && BR.busy !== "ai")) return; if (!e.url && !str(e.name, 60) && !e.dirty){ toast("Choose the logo or the colors first."); return; } if (!sure(b, "Click again to confirm")) return;
  const sid = S.cur; BR.busy = "save"; e.err = ""; brDraw();
  try {
    let logo = e.logo || "", icon = e.icon || ""; if (e.url && !logo) logo = (await TC.api("POST", "brand/file", {data:b64(e.url)})).id; if (e.url) icon = (await TC.api("POST", "brand/file", {data:b64(await iconOf(e))})).id;
    if (S.cur !== sid) throw new Error("Another cruise was opened. Nothing was changed.");
    await putBrand({main:e.main, accent:e.accent, head:e.head, ...(e.url ? {logo, icon, w:e.w, h:e.h, solid:e.solid === true} : {}), name:str(e.name, 60), hello:str(e.hello, 160), quiet:e.quiet === "1"}); BR.busy = ""; brDraw(); toast(S.cur === S.live ? "Saved. Guest phones follow within a minute." : "Saved. Guests see it when this cruise opens for them.");
  } catch(x){ BR.busy = ""; if (x && x.status === 401) return signedOut(); e.err = (x && x.message) || "The brand could not be saved. Check the connection."; brDraw(); toast(e.err); }
}
async function brandClick(b, c){
  const e = BR.edit;
  if (c === "bropen") return brandOpen();
  if (c === "broff"){ if (!sure(b, "Click again to confirm")) return; b.disabled = true; try { await putBrand(null); toast("This cruise has the Transcend look again."); } catch(x){ if (x.status === 401) return signedOut(); b.disabled = false; toast(x.message || "This could not be changed. Check the connection."); } return; }
  if (!e) return;
  if (c === "brpick") $("#brFile").click();
  else if (c === "brnologo"){ Object.assign(e, {url:"", logo:"", icon:"", cols:[], pals:[], boxed:false, solid:false, dirty:true}); brDraw(); }
  else if (c === "brpal"){ const p = e.pals[+b.dataset.i]; if (p){ wear(e, p); if (e.cols.length) e.head = window.TC_LOOK.head(e.cols, e); brDraw(); } }
  else if (c === "brset"){ e[b.dataset.k] = b.dataset.v; e.dirty = true; if (b.dataset.k === "bg" && BR.raw) brandLogo(null, true); else brDraw(); }
  else if (c === "brsave") brandSave(b);
  else if (c === "brcancel"){ BR.edit = null; BR.raw = null; brDraw(); }
}
/* A color or a word is typed: the two phones follow at once. A color that cannot be read is made readable, and the page says so. */
function brandType(el){
  const e = BR.edit, k = el.dataset.br; if (!e) return; e.dirty = true;
  if (k === "main" || k === "accent"){ const want = el.value.toUpperCase(), s = window.TC_LOOK.safe({main:e.main, accent:e.accent, [k]:want}); Object.assign(e, s); e.fixed = s[k] !== want ? `Made ${k === "main" ? "darker" : "lighter"} so guests can read the text: ${s[k]}.` : ""; }
  else e[k] = el.value;
  const p = $("#brPhones"); if (p) p.innerHTML = phonesHTML(e);
}

/* ---------- the ships, and moving a cruise from one ship to another ---------- */
function shipsHTML(){
  if (!isAdmin()) return "";
  return `<h2 class="h2">Our <em>ships</em></h2><p class="body">Every ship has its own cruises, its own team, its own guest link and QR code. A ship with no cruise is not visible to guests.</p>
    <table class="mx ships"><tbody>${S.ships.map(x => `<tr data-id="${esc(x.id)}"><td><input class="in" value="${esc(x.name)}" maxlength="40" aria-label="Name of the ship"></td><td class="r"><button class="cw-link" data-c="shipname" data-id="${esc(x.id)}">Save the name</button></td></tr>`).join("")}
    <tr><td><input class="in" id="shipNew" maxlength="40" placeholder="Name of a new ship" aria-label="Name of a new ship"></td><td class="r"><button class="cw-link" data-c="shipadd">Add this ship</button></td></tr></tbody></table>`;
}
async function shipSave(b, c){
  const i = b.closest("tr").querySelector("input"), name = str(i.value, 40), id = b.dataset.id || ""; if (name.length < 3){ toast("Type the name of the ship."); i.focus(); return; }
  if (id && name === shipOf(id)){ toast("This is already its name."); return; } if (!sure(b, "Click again to confirm")) return; b.disabled = true;
  try { await TC.api(id ? "PATCH" : "POST", "ships" + (id ? "/" + id : ""), {name}); if (!id) i.value = ""; await loadWorkspace(false, true); renderAll(); toast(id ? "The name is saved." : `${name} is on the list.`); }
  catch(e){ if (e.status === 401) return signedOut(); toast(e.message || "This could not be saved. Check the connection."); } b.disabled = false;
}
function moveSheet(el){
  const c = cruiseOf(S.cur), to = el.value; el.value = S.ship; if (!c || to === S.ship) return;
  TC.sheet("Ship", `<div><span class="caps">${esc(cruiseLabel(c))}</span><h2 id="dlgTitle">Move it to <em>${esc(shipOf(to))}?</em></h2><p class="lede">The whole cruise moves: its program, its guests and its ratings. The team of ${esc(shipOf(S.ship))} no longer sees it, the team of ${esc(shipOf(to))} does.</p></div>
    <p class="err" id="err" role="alert"></p><button class="btn" data-c="movego" data-v="${esc(to)}">Yes, move it</button><button class="btn out" data-act="close">No, keep it here</button>`);
}
async function moveGo(b){
  if (b.disabled) return; b.disabled = true; const to = b.dataset.v, sid = S.cur;
  try { if (saveT || (S.draftVer === 0 && (cruiseOf(sid) || {}).kind === "draft")){ clearTimeout(saveT); saveT = null; await pushDraft(); } await TC.api("PUT", "cruises/" + encodeURIComponent(sid) + "/ship", {ship:to}); S.sailings = null; await loadWorkspace(false, true, sid, ""); TC.closeSheet(); renderAll(); toast(`The cruise is on ${shipOf(to)} now.`); }
  catch(e){ if (e.status === 401){ TC.closeSheet(); return signedOut(); } b.disabled = false; TC.fail(e.message); }
}
/* An access level changes what a person can see, so the list asks first and only then changes. */
function roleSheet(el){
  const tr = el.closest("tr"), id = tr && tr.dataset.id, u = id && (S.users || []).find(x => x.id === id), to = el.value; if (!u || !ROLES[to]) return;
  el.value = u.role; if (to === u.role) return;
  const sees = ROLES[to].sections.map(k => k === "feedback" ? FB(to) : TABS[k]).join(", ");
  TC.sheet("Access level", `<div><h2 id="dlgTitle">Change this <em>access level?</em></h2><p class="lede">${esc(u.name)} has ${esc(ROLES[u.role].label.toLowerCase())} access now. With ${esc(ROLES[to].label.toLowerCase())} access ${esc(u.name)} sees: ${esc(sees)}${ROLES[to].edit ? "" : ", view only"}, ${to === "ship" ? "on one ship only" : "of the whole fleet"}.</p></div>
    ${to === "ship" && S.ships.length > 1 ? `<div class="field"><label class="caps" for="urShip">Which ship</label><select id="urShip">${S.ships.map(x => `<option value="${esc(x.id)}" ${x.id === S.ship ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>` : ""}
    <p class="err" id="err" role="alert"></p>
    <button class="btn" data-c="urolego" data-id="${esc(u.id)}" data-role="${esc(to)}">Yes, change to ${esc(ROLES[to].label.toLowerCase())}</button><button class="btn out" data-act="close">No, keep ${esc(ROLES[u.role].label.toLowerCase())}</button>`);
}
async function roleGo(b){
  if (b.disabled) return; b.disabled = true; const id = b.dataset.id, role = b.dataset.role, u = (S.users || []).find(x => x.id === id);
  const at = document.getElementById("urShip");
  try { S.users = (await TC.api("PATCH", "users/" + id, {role, ...(role === "ship" && at ? {ships:[at.value]} : {})})).users; TC.closeSheet(); renderMain(); toast(`${u ? u.name : "This person"} now has ${ROLES[role].label.toLowerCase()} access.`); }
  catch(e){ if (e.status === 401){ TC.closeSheet(); return signedOut(); } b.disabled = false; TC.fail(e.message); }
}


/* ---------- FraudProt: ratings that may not come from a guest. For management, executives and the admin.
   Nothing is decided by the app. It shows the facts, the AI gives its view, and a person approves, discards or bans. ---------- */
const frLink = () => LIVE() && me().sections.includes("fraud") ? `<p class="fr-link ${S.openFraud ? "warn" : ""}"><button class="cw-link" data-c="nav" data-s="fraud">FraudProt</button><span>${S.openFraud ? `${S.openFraud} ${S.openFraud === 1 ? "rating is" : "ratings are"} waiting for a fraud check${TC.role === "ship" ? " by the office" : ""}.` : "Fraud protection is on. Nothing is waiting."}</span></p>` : "";
const FR_WHY = {
  crew:["Crew phone sent guest feedback", "A team or crew member signed in on this phone. Guest feedback should never come from it."],
  twice:["Second survey for the same cruise", "This phone had already sent an end of cruise survey for this cruise."],
  often:["More than 2 surveys in 30 days", "Guests rarely sail more than two cruises in a month. Two guests sharing one phone can be the reason."],
  banned:["Banned phone tried again", "This phone was banned by the team. Its feedback stays out of every number unless you approve it."]};
const FR_KIND = {survey:"End of cruise survey", pulse:"Mid-cruise answer", recommend:"Recommend answer", rating:"Quick rating"};
const FR_STATE = {open:"Waiting for your decision", approved:"Approved. It counts.", discarded:"Discarded. Out of every number.", blocked:"Blocked. Out of every number."};
const frWhen = t => t ? new Date(t).toLocaleString("en-US", {month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit"}) : "never";
async function loadFraud(){
  try { S.fraud = await TC.api("GET", "fraud"); S.openFraud = S.fraud.cases.filter(c => c.status === "open").length; renderHead(); }
  catch(e){ if (e.status === 401) return signedOut(); S.fraud = S.fraud || {cases:[]}; toast(e.message); }
  if (section === "fraud") renderMain();
}
function fraudHTML(){
  if (!LIVE()) return `<div class="rp"><span class="caps">FraudProt</span><h1>Fraud <em>protection</em></h1><p class="rp-lede">On the live site this page lists ratings that may not come from a guest. The preview has no guests, so there is nothing to check here.</p></div>`;
  if (!S.fraud){ loadFraud(); return `<div class="rp"><p class="cw-hint">Checking the ratings</p></div>`; }
  const L = S.fraud.cases, open = L.filter(c => c.status === "open"), out = L.filter(c => c.status === "discarded" || c.status === "blocked"), banned = new Set(L.filter(c => c.bannedAt).map(c => c.device));
  const row = (k, v) => `<div><dt class="caps">${k}</dt><dd>${v}</dd></div>`, office = TC.role !== "ship";
  const real = c => c.realBy ? `<p class="fr-real"><b>The ship team says this is a real guest</b>${esc(c.realBy)}, ${frWhen(c.realAt)}</p>` : "";
  /* The ship team: what was flagged and why, never how the phone was recognized. One button, and it only leaves a note for the office. */
  const shipCard = c => { const cr = cruiseOf(c.sid) || (S.sailings || []).find(x => x.sid === c.sid), why = (c.reasons || []).map(r => FR_WHY[r]).filter(Boolean);
    return `<article class="fr-case ${esc(c.status)}"><header><span class="caps">${c.status === "open" ? "Waiting for the office to decide" : FR_STATE[c.status] || ""}</span><span class="caps">${frWhen(c.at)}</span></header>
      <h3>${why.map(w => esc(w[0])).join(" and ") || "Flagged"}</h3>${real(c)}
      <dl class="fr-kv">${row("Attempt", `${FR_KIND[c.kind] || esc(c.kind)}, ${c.rating} of ${c.kind === "recommend" ? 10 : 5}`)}${row("Cruise", esc(((cr && (cr.title || cr.name)) || c.sid) + (cr && cr.ship && S.ships.length > 1 ? ", " + shipOf(cr.ship) : "")))}</dl>
      ${c.realBy ? "" : `<div class="acts"><button class="cw-btn out" data-c="fraud" data-a="real" data-id="${esc(c.id)}">This is a real guest</button></div>`}</article>`; };
  const card = c => { const fp = c.fp || {}, cr = cruiseOf(c.sid) || (S.sailings || []).find(x => x.sid === c.sid), why = (c.reasons || []).map(r => FR_WHY[r]).filter(Boolean);
    return `<article class="fr-case ${esc(c.status)}"><header><span class="caps">${FR_STATE[c.status] || ""}${c.by ? " By " + esc(c.by) + ", " + frWhen(c.decidedAt) + "." : ""}</span><span class="caps">${frWhen(c.at)}</span></header>
      <h3>${why.map(w => esc(w[0])).join(" and ") || "Flagged"}</h3>${why.map(w => `<p class="cw-hint">${esc(w[1])}</p>`).join("")}${real(c)}
      <p class="fr-ai"><b>AI check</b>${c.ai ? esc(c.ai) : S.fraud.ai ? "The AI has not looked at this one yet. Open this page again in a moment." : "The AI is switched off on this site, so there is no second opinion here."}</p>
      <dl class="fr-kv">${row("Attempt", `${FR_KIND[c.kind] || esc(c.kind)}, ${c.rating} of ${c.kind === "recommend" ? 10 : 5}`)}${row("Cruise", esc(((cr && (cr.title || cr.name)) || c.sid) + (cr && cr.ship && S.ships.length > 1 ? ", " + shipOf(cr.ship) : "")))}${row("On page", esc(c.page || "not known"))}
        ${row("Phone ID", `<code>${esc(c.device)}</code>`)}${row("Fingerprint", `<code>${esc(c.fph || "none")}</code>`)}${row("Network", `<code>${esc(c.src || "none")}</code>`)}
        ${row("Browser", esc(fp.ua || "not known"))}${row("Screen", esc(fp.scr || "not known"))}${row("Language and time zone", esc([fp.lang, fp.tz].filter(Boolean).join(", ") || "not known"))}
        ${row("Phone first seen", frWhen(c.firstSeen))}${row("Crew sign in on this phone", c.crewAt ? frWhen(c.crewAt) + (c.crewHow ? ", " + esc(c.crewHow) : "") : "never")}
        ${row("Feedback from this phone", `${c.sent} sent, on ${c.cruises} ${c.cruises === 1 ? "cruise" : "cruises"}, ${c.cases} flagged`)}${row("Ban", c.bannedAt ? "Banned by " + esc(c.bannedBy) + ", " + frWhen(c.bannedAt) : "Not banned")}</dl>
      <div class="acts">${c.status !== "approved" ? `<button class="cw-btn" data-c="fraud" data-a="approve" data-id="${esc(c.id)}">Approve</button>` : ""}${c.status === "open" || c.status === "approved" ? `<button class="cw-btn out" data-c="fraud" data-a="discard" data-id="${esc(c.id)}">Discard</button>` : ""}<button class="cw-btn out" data-c="fraud" data-a="${c.bannedAt ? "unban" : "ban"}" data-id="${esc(c.id)}">${c.bannedAt ? "Lift the ban" : "Ban this phone"}</button></div></article>`; };
  return `<div class="rp fr"><p class="fr-link"><button class="cw-link" data-c="nav" data-s="feedback">Back to ${FB()}</button></p><div class="rp-top"><span class="caps">All cruises</span><span class="caps">No names, no staterooms, no location</span></div>
    <h1>Fraud <em>protection</em></h1>
    <p class="rp-lede">${!L.length ? "Nothing has been flagged. Every rating so far looks like it came from a guest." : open.length ? `${open.length} ${open.length === 1 ? "rating is" : "ratings are"} waiting for ${office ? "your decision" : "the office to decide"}.` : "Every flagged rating has been decided."}</p>
    <dl class="facts rp-combined">${row("Waiting", open.length)}${row("Approved", L.filter(c => c.status === "approved").length)}${row("Out of the numbers", out.length)}${row("Banned phones", banned.size)}</dl>
    <p class="cw-hint">${office ? "Approve: the rating counts. Discard: it leaves every number and stays in this list, nothing is deleted. Ban: the phone keeps the app and sees the usual thank you, and whatever it sends from then on stays out of the numbers. Discard and Ban ask twice." : "The office decides what happens with a flagged rating. If you know that one came from a real guest, say so here. The office sees your note with your name."}</p>
    ${L.map(office ? card : shipCard).join("")}</div>`;
}
async function fraudDo(b){
  const a = b.dataset.a; if (a === "discard" && !sure(b, "Tap again to discard")) return; if (a === "ban" && !sure(b, "Tap again to ban")) return; if (a === "real" && !sure(b, "Tap again to confirm")) return;
  b.disabled = true;
  try { await TC.api("POST", "fraud", {id:b.dataset.id, act:a}); toast({approve:"Approved. It counts.", discard:"Discarded. It is out of every number.", ban:"This phone is banned.", unban:"The ban is lifted.", real:"Noted. The office will see it."}[a] || "Done."); S.fb = null; S.sailings = null; await loadFraud(); }
  catch(e){ b.disabled = false; if (e.status === 401) return signedOut(); toast(e.message); }
}

/* ---------- insights: what guests open and tap. For executives and the admin. ---------- */
const BAR = (label, v, max, right, tip) => `<div class="bl" title="${esc(tip || "")}"><span>${esc(label)}</span><i><b style="width:${max ? Math.max(0, Math.min(100, v/max*100)).toFixed(1) : 0}%"></b></i><em>${right}</em></div>`;
const ITIPS = {
  dev:"How many different phones and laptops opened the app on this sailing. Each one is counted once, however often it is used. Devices where a team member has signed in are left out.",
  opens:"How many times the app was opened in total.",
  per:"Opens divided by devices. A high number means guests come back to the app. A number near 1 means they looked once.",
  home:"Devices that opened the app from the home screen icon. These guests installed it.",
  yhc:"How many times guests tapped the button that opens Your Health Companion."};
async function loadInsights(){
  try { const r = await TC.api("GET", "insights?sid=" + encodeURIComponent(SID())); if (r.sid && r.sid !== SID()) return; S.ins = r; }
  catch(e){ if (e.status === 401) return signedOut(); S.ins = S.ins || {totals:{total:0}}; toast(e.message); }
  if (section === "insights") renderMain();
}
function demoInsights(){
  const days = P().days, ev = days.flatMap(d => d.events).filter(e => e.cat === "show" || e.cat === "act").slice(0, 8), n = [41, 33, 29, 22, 18, 14, 11, 9];
  return {totals:{total:900, opens:312, devices:47, installed:29, yhc:23, yhcDevices:17, larger:11},
    days:days.slice(0, 3).map((d, i) => ({d:TC.dateFor(P(), i).toLocaleDateString("en-CA"), opens:[88, 121, 103][i], devices:[38, 45, 41][i]})),
    tabs:[{name:"route", n:96, devices:39}, {name:"feedback", n:58, devices:27}, {name:"health", n:44, devices:25}, {name:"program", n:71, devices:36}],
    events:ev.map((e, i) => ({name:e.title, n:n[i], devices:Math.round(n[i] * .8)})), viewed:[{ref:"2", n:64}, {ref:"3", n:52}, {ref:"4", n:31}, {ref:"1", n:22}],
    cities:days.slice(0, 6).map((d, i) => ({name:d.port, n:[48, 39, 35, 27, 19, 12][i], devices:[31, 27, 24, 20, 15, 10][i]})),
    maps:days.slice(0, 5).map((d, i) => { const s = ((window.TC_PORTS || {})[TC.portKey(d.port)] || {}).see || []; return s[0] ? {name:s[0][0], port:d.port, n:[29, 22, 17, 11, 8][i], devices:[21, 17, 14, 9, 7][i]} : null; }).filter(Boolean),
    hours:[[7,14],[8,31],[9,22],[10,9],[12,18],[13,12],[16,26],[17,44],[18,52],[19,21],[21,33],[22,17]].map(([h, c]) => ({h, n:c})),
    install:{shown:44, tap:33, accepted:21, later:9}, forms:{phone:43, laptop:4}, feedback:{opened:27, sent:19, quick:11, pulse:14, survey:9}};
}
function insightsHTML(){
  if (!LIVE()) return `<div class="rp"><span class="caps">Insights</span><h1>Guest <em>insights</em></h1><p class="rp-lede">On the live site this page shows what guests open and tap. The preview has no guests, so there is nothing to count here.</p></div>`;
  if (!S.ins){ loadInsights(); return `<div class="rp"><p class="cw-hint">Loading guest activity</p></div>`; }
  const isDemo = !S.ins.totals.total && S.insExample, d = isDemo ? demoInsights() : S.ins, t = d.totals, g = P().guests, days = P().days;
  const top = `<div class="rp-top"><span class="caps">${esc(P().title || "This cruise")}</span><span class="caps">No names, no staterooms, no location</span></div>`;
  if (!t.total) return `<div class="rp">${top}<h1>No guest activity <em>yet</em></h1><p class="rp-lede">Counting starts with the first guest who opens the app. Devices where the team has signed in are not counted.</p><div class="acts"><button class="cw-btn out" data-c="insexample">See this page with example numbers</button></div>${reportsHTML("insights")}</div>`;
  const SEC = {program:"Program", route:"Itinerary", feedback:"Feedback", health:"Health"}, tabs = Object.fromEntries(d.tabs.map(x => [x.name, x])), sec = Object.keys(SEC).map(k => ({k, n:(tabs[k] ? tabs[k].n : 0) + (k === "program" ? t.opens : 0), dv:tabs[k] ? tabs[k].devices : k === "program" ? t.devices : 0})).sort((a, b) => b.n - a.n);
  const mx = a => Math.max(1, ...a), hr = Array.from({length:24}, (_, h) => (d.hours.find(x => x.h === h) || {n:0}).n), peak = hr.indexOf(Math.max(...hr)), hl = h => ((h % 12) || 12) + (h < 12 ? " AM" : " PM");
  const inst = d.install, got = Math.max(inst.accepted || 0, inst.installed || 0, t.installed || 0), fun = [["Saw the pop-up", inst.shown || 0], ["Tapped Add to my phone", inst.tap || 0], ["Opened it from the home screen", got], ["Chose Not now", inst.later || 0]];
  const fbk = d.feedback || {opened:0, sent:0}, dl = s => new Date(s + "T12:00").toLocaleDateString("en-US", {weekday:"short", month:"short", day:"numeric"});
  return `<div class="rp">${top}
    <h1>Guests opened the app <em>${t.opens} ${t.opens === 1 ? "time" : "times"}</em></h1>
    <p class="rp-lede">${t.devices} ${t.devices === 1 ? "device" : "devices"}${g ? " for " + esc(g) + " guests on board" : ""}. ${t.installed} put it on the home screen. ${Math.max(...hr) ? "The busiest hour is " + hl(peak) + "." : ""}${d.events[0] ? ` The most opened event is ${esc(d.events[0].name)}.` : ""}</p>
    ${isDemo ? `<p class="rp-flag"><b>Example numbers.</b> These are not from guests. <button class="cw-link" data-c="insexample">Hide the example</button></p>` : ""}
    <dl class="facts five"><div><dt class="caps">Devices ${TIP(ITIPS.dev)}</dt><dd>${t.devices}${g ? `<small>${(t.devices / g).toFixed(1)} per guest</small>` : ""}</dd></div>
      <div><dt class="caps">Opens ${TIP(ITIPS.opens)}</dt><dd>${t.opens}</dd></div>
      <div><dt class="caps">Opens per device ${TIP(ITIPS.per)}</dt><dd>${t.devices ? (t.opens / t.devices).toFixed(1) : "n/a"}</dd></div>
      <div><dt class="caps">On the home screen ${TIP(ITIPS.home)}</dt><dd>${t.installed}<small>${t.devices ? Math.round(t.installed / t.devices * 100) : 0}% of devices</small></dd></div>
      <div><dt class="caps">Health Companion ${TIP(ITIPS.yhc)}</dt><dd>${t.yhc}<small>${t.yhcDevices} ${t.yhcDevices === 1 ? "device" : "devices"}</small></dd></div></dl>
    <div class="rp-cols">
      <section><h2 class="h2">What guests <em>look at</em></h2>${sec.map(x => BAR(SEC[x.k], x.n, mx(sec.map(y => y.n)), `${x.n}<small>${x.dv} dev.</small>`, `${SEC[x.k]}: opened ${x.n} times on ${x.dv} devices`)).join("")}</section>
      <section><h2 class="h2">Most opened <em>city pages</em></h2>${(d.cities || []).length ? d.cities.slice(0, 8).map(x => BAR(x.name, x.n, d.cities[0].n, `${x.n}<small>${x.devices} dev.</small>`, `${x.name}: opened ${x.n} times on ${x.devices} devices`)).join("") : `<p class="cw-hint">No city page has been opened yet.</p>`}</section>
      <section><h2 class="h2">Opened in <em>Google Maps</em></h2>${(d.maps || []).length ? d.maps.slice(0, 8).map(x => BAR(x.name + (x.port ? ", " + x.port : ""), x.n, d.maps[0].n, `${x.n}<small>${x.devices} dev.</small>`, `${x.name}${x.port ? " in " + x.port : ""}: opened in Google Maps ${x.n} times on ${x.devices} devices`)).join("") : `<p class="cw-hint">No place has been opened in Google Maps yet. Every place on a city page has the button.</p>`}</section>
      <section><h2 class="h2">Most opened <em>events</em></h2>${d.events.length ? d.events.slice(0, 8).map(x => BAR(x.name, x.n, d.events[0].n, `${x.n}<small>${x.devices} dev.</small>`, `${x.name}: opened ${x.n} times on ${x.devices} devices`)).join("") : `<p class="cw-hint">No event has been opened yet.</p>`}</section>
      <section><h2 class="h2">Day by <em>day</em></h2>${d.days.length ? d.days.map(x => BAR(dl(x.d), x.opens, mx(d.days.map(y => y.opens)), `${x.opens}<small>${x.devices} dev.</small>`, `${dl(x.d)}: ${x.opens} opens on ${x.devices} devices`)).join("") : `<p class="cw-hint">Nothing yet.</p>`}</section>
      <section><h2 class="h2">When they <em>look</em></h2><div class="hrs" role="img" aria-label="Activity by hour of the day. Busiest hour ${hl(peak)}">${hr.map((v, h) => `<i title="${hl(h)}: ${v}" style="height:${(v / mx(hr) * 100).toFixed(1)}%" class="${h === peak && v ? "pk" : ""}"></i>`).join("")}</div><div class="hrs-x"><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span></div></section>
      <section><h2 class="h2">Days guests <em>check</em></h2>${d.viewed.length ? d.viewed.slice(0, 8).map(x => BAR(`Day ${x.ref}${days[x.ref - 1] ? ", " + days[x.ref - 1].port : ""}`, x.n, d.viewed[0].n, `${x.n}`, `Day ${x.ref} was opened ${x.n} times`)).join("") : `<p class="cw-hint">Guests have only looked at the day they opened on.</p>`}</section>
      <section><h2 class="h2">Install <em>pop-up</em></h2>${fun.map(([l, v]) => BAR(l, v, mx(fun.map(f => f[1])), `${v}<small>dev.</small>`, `${l}: ${v} devices`)).join("")}</section>
      <section><h2 class="h2">Feedback <em>path</em></h2>${[["Saw a feedback page or question", fbk.opened], ["Sent a quick rating", fbk.quick ?? fbk.sent], ["Answered the mid-cruise question", fbk.pulse || 0], ["Sent the end of cruise survey", fbk.survey || 0]].map(([l, v], _i, all) => BAR(l, v, mx(all.map(x => x[1])), `${v}<small>dev.</small>`, "")).join("")}<p class="cw-hint">Counted in phones, not in answers. Team phones and phones that ask not to be counted are left out, so this can be lower than the KPI page.</p></section>
      <section><h2 class="h2">Phones and <em>laptops</em></h2>${BAR("Phone", d.forms.phone || 0, mx([d.forms.phone || 0, d.forms.laptop || 0]), `${d.forms.phone || 0}`, "")}${BAR("Laptop", d.forms.laptop || 0, mx([d.forms.phone || 0, d.forms.laptop || 0]), `${d.forms.laptop || 0}`, "")}${BAR("Switched to larger text", t.larger || 0, Math.max(1, t.devices), `${t.larger || 0}`, "Devices where the guest chose larger text")}</section></div>${isDemo ? "" : reportsHTML("insights")}</div>`;
}
/* ---------- share: the code and the link guests use to open the app ---------- */
/* The address guests are given: the main address of the live site, also when the team works on another address of it. */
const appUrl = () => S.home || location.origin + location.pathname.replace(/index\.html$/, "");
/* The address of the ship that is open. The first ship keeps the plain address: it stands on every code that was ever printed for it. */
const shipUrl = () => (!S.ship || S.ship === "connect" ? appUrl() : appUrl() + (["evolve", "create"].includes(S.ship) ? "" : "?s=") + S.ship);      /* /evolve and /create are known to site/404.html */
function shareHTML(){
  const url = shipUrl(), team = appUrl() + "#crew";
  return `<div class="pg"><span class="caps">For guests</span><h1>Share the <em>app</em></h1><p class="rp-lede">${S.ships.length > 1 ? `The code and the link of <b>${esc(shipOf(S.ship))}</b>. Every ship has its own. ` : ""}Guests scan the code or open the link. No store, no password. The app then offers to add itself to their home screen.</p>
    <div class="share"><div class="card" id="shCard"><img src="img/logo.png" alt="Transcend"><div class="qr" id="shQr" data-keep role="img" aria-label="QR code that opens the app"></div><p class="t">Your daily program</p><p class="s">Point your phone camera at the code</p><p class="u">${esc(url.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</p></div>
      <div><div class="field"><label class="caps" for="shUrl">Guest link</label><input id="shUrl" readonly value="${esc(url)}"></div>
        <div class="acts"><button class="cw-btn" data-c="copy" data-v="${esc(url)}" data-ok="Link copied.">Copy the link</button><button class="cw-btn out" data-c="printcard">Print the card</button><button class="cw-btn out" data-c="saveqr">Save the code as a picture</button></div>
        ${(() => { const x = LIVE() && cruiseOf(S.cur); if (!x || x.kind === "draft" || !x.a) return ""; const u = appUrl() + "?c=" + encodeURIComponent(x.sid);
          return `<h2 class="h2">Link for <em>this cruise</em></h2><p class="body"><b>${esc(cruiseLabel(x))}.</b> Send this one to guests before they come on board, also while another cruise is still running. It tells them when their cruise starts and where the ship is. From the start it opens their daily program.</p><div class="field"><label class="caps" for="shCruise">Cruise link</label><input id="shCruise" readonly value="${esc(u)}"></div>
          <div class="acts"><button class="cw-btn" data-c="copy" data-v="${esc(u)}" data-ok="Cruise link copied.">Copy the cruise link</button><button class="cw-btn out" data-c="saveqr" data-v="${esc(u)}">Save its code as a picture</button></div>${afterHTML(x)}`; })()}
        <h2 class="h2">Where to <em>put it</em></h2><p class="body">Print the card for reception, the staterooms and the daily program sheet. Put the link in the welcome message.</p>
        <h2 class="h2">Team <em>sign in</em></h2><p class="body">For the team only. Do not print this one.</p><div class="field"><label class="caps" for="shTeam">Team link</label><input id="shTeam" readonly value="${esc(team)}"></div>
        <div class="acts"><button class="cw-btn out" data-c="copy" data-v="${esc(team)}" data-ok="Team link copied.">Copy the team link</button></div></div></div></div>`;
}
/* ---------- After the cruise: two survey links for one cruise. One for its guests: the end of cruise survey of the app, to send by
   email or WhatsApp. One for the client who chartered the ship: four questions at most, written by the office. The office chooses
   until which day each link is open. The ship team sees the guest link, to hand it on. ---------- */
const LK = {v:{}, edit:""};      /* what is typed into the fields below, and which link is being changed */
const QK = {stars:"Stars, 1 to 5", ten:"A number, 0 to 10", words:"A few words"};
async function loadLinks(){
  const sid = SID(); if (LK.busy === sid) return; LK.busy = sid;
  try { const r = await TC.api("GET", "links?sid=" + encodeURIComponent(sid)); if (SID() === sid) S.links = r; } catch(e){ if (e.status === 401) return signedOut(); if (SID() === sid) S.links = {sid, guest:null, off:true}; }
  LK.busy = ""; if (section === "share") renderMain();
}
function afterHTML(x){
  const top = `<h2 class="h2" id="lkTop">After the <em>cruise</em></h2>`;
  if (!S.links || S.links.sid !== x.sid){ loadLinks(); return `${top}<p class="cw-hint">Loading the survey links</p>`; }
  if (S.links.off) return `${top}<p class="cw-hint">The survey links could not be loaded. Check the connection and open this page again.</p>`;
  const office = TC.role === "management" || TC.role === "admin", L = S.links, g = L.guest, c = L.client, long = d => dayText(d, {weekday:"long", month:"long", day:"numeric", year:"numeric"}), today = (S.now || "").slice(0, 10) || isoOf(new Date());
  const val = (k, d) => (LK.v[k] !== undefined ? LK.v[k] : d || ""), day = (k, d) => `<div class="field lk-day"><label class="caps" for="lk_${k}">Open until</label><input type="date" id="lk_${k}" data-lk="${k}" min="${today}" value="${esc(val(k, d))}"><small>The last day the link works, to the end of that day, ship time.</small></div>`;
  const state = l => `<p class="lk-st ${l.open ? "" : "shut"}">${l.open ? `Open until ${esc(long(l.until))}.` : `Closed since ${esc(long(l.until))}. Choose a later day to open it again.`}</p>`;
  const gu = g ? appUrl() + "?c=" + encodeURIComponent(x.sid) + "&r=" + g.key : "", cu = c ? appUrl() + "client?k=" + c.key : "";
  const guest = `<h3 class="lk-h">Guest survey</h3><p class="body">The end of cruise survey of the app, for the guests of this cruise once they are home. Send them the link by email or WhatsApp. Their answers count in the KPI of this cruise, like the ones given on board.</p>${
    !g ? (office ? `${day("gu")}<div class="acts"><button class="cw-btn" data-c="lkmake" data-k="guest">Create the guest link</button></div>` : `<p class="cw-hint">The office has not made this link yet.</p>`)
    : `${state(g)}<div class="field"><label class="caps" for="lkGuest">Guest survey link</label><input id="lkGuest" readonly value="${esc(gu)}"></div>
      <div class="acts"><button class="cw-btn" data-c="copy" data-v="${esc(gu)}" data-ok="Survey link copied.">Copy the link</button><a class="cw-btn out" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(gu)}">Send by WhatsApp</a><a class="cw-btn out" href="mailto:?body=${encodeURIComponent(gu)}">Send by email</a><button class="cw-btn out" data-c="saveqr" data-v="${esc(gu)}">Save its code as a picture</button></div>
      ${!office ? "" : LK.edit === "guest" ? `${day("gu", g.until)}<div class="acts"><button class="cw-btn" data-c="lkmake" data-k="guest">Save the day</button><button class="cw-btn out" data-c="lkcancel">Cancel</button></div>` : `<div class="acts lk-more"><button class="cw-link" data-c="lkedit" data-k="guest">Change the last day</button><button class="cw-link red" data-c="lkclose" data-k="guest">Close this link</button></div>`}`}`;
  if (L.client === undefined) return top + guest;       /* the ship team: the client survey is a matter of the office */
  const qs = c ? c.questions : L.standard || [], form = () => `${[0, 1, 2, 3].map(i => `<div class="lk-q"><div class="field"><label class="caps" for="lk_q${i}">Question ${i + 1}</label><input id="lk_q${i}" data-lk="q${i}" maxlength="200" value="${esc(val("q" + i, qs[i] && qs[i].q))}"></div>
      <div class="field"><label class="caps" for="lk_t${i}">Answered with</label><select id="lk_t${i}" data-lk="t${i}">${Object.entries(QK).map(([k, t]) => `<option value="${k}" ${val("t" + i, (qs[i] && qs[i].t) || "stars") === k ? "selected" : ""}>${t}</option>`).join("")}</select></div></div>`).join("")}${day("cl", c && c.until)}`;
  const client = `<h3 class="lk-h">Client survey</h3><p class="body">For the client who chartered the ship. Four questions at most, in your own words. ${c ? "" : (L.standard || []).length ? "These are the questions of your last client survey. Change them as you like." : "What you write here is kept as your standard for the next cruise."}</p>${
    !office ? (c ? `${state(c)}<p class="cw-hint">${c.answers} ${c.answers === 1 ? "answer" : "answers"} so far, on the KPI page.</p>` : `<p class="cw-hint">The office has not made this link yet.</p>`)
    : !c ? `${form()}<div class="acts"><button class="cw-btn" data-c="lkmake" data-k="client">Create the client link</button></div>`
    : `${state(c)}<div class="field"><label class="caps" for="lkClient">Client survey link</label><input id="lkClient" readonly value="${esc(cu)}"></div>
      <div class="acts"><button class="cw-btn" data-c="copy" data-v="${esc(cu)}" data-ok="Survey link copied.">Copy the link</button><a class="cw-btn out" href="mailto:?body=${encodeURIComponent(cu)}">Send by email</a><a class="cw-btn out" target="_blank" rel="noopener" href="${esc(cu)}">See it as the client</a></div>
      <p class="cw-hint">${c.answers} ${c.answers === 1 ? "answer" : "answers"} so far${c.answers ? `. <button class="cw-link" data-c="nav" data-s="feedback">See them on the KPI page</button>` : "."}</p>
      ${LK.edit === "client" ? `${form()}<div class="acts"><button class="cw-btn" data-c="lkmake" data-k="client">Save the changes</button><button class="cw-btn out" data-c="lkcancel">Cancel</button></div>` : `<ol class="lk-list">${c.questions.map(q => `<li>${esc(q.q)}<small>${QK[q.t]}</small></li>`).join("")}</ol><div class="acts lk-more"><button class="cw-link" data-c="lkedit" data-k="client">Change the questions or the last day</button><button class="cw-link red" data-c="lkclose" data-k="client">Close this link</button></div>`}`}`;
  return `${top}<p class="body">Two links to collect reviews once this cruise is over. Each one stays open until the day you choose.</p>${guest}${client}`;
}
async function linkClick(b, c){
  const kind = b.dataset.k === "client" ? "client" : "guest", sid = S.cur, to = "links?sid=" + encodeURIComponent(sid);
  if (c === "lkedit"){ LK.edit = kind; LK.v = {}; return renderMain(); } if (c === "lkcancel"){ LK.edit = ""; LK.v = {}; return renderMain(); }
  try {
    if (c === "lkmake"){ const has = S.links && S.links[kind], f = id => { const el = $("#lk_" + id); return el ? el.value : ""; }, until = f(kind === "client" ? "cl" : "gu"), questions = kind === "client" ? [0, 1, 2, 3].map(i => ({q:str(f("q" + i), 200), t:f("t" + i) || "stars"})).filter(x => x.q) : undefined;
      if (questions && !questions.length){ toast("Write at least one question."); const el = $("#lk_q0"); if (el) el.focus(); return; } if (!ISO.test(until)){ toast("Choose the last day the link is open."); const el = $("#lk_" + (kind === "client" ? "cl" : "gu")); if (el) el.focus(); return; }
      if (!sure(b, has ? "Click again to save" : "Click again to create the link")) return; b.disabled = true;
      const r = await TC.api("PUT", to, {kind, until, ...(questions ? {questions} : {})}); if (S.cur !== sid) return; S.links = r; S.cl = null; LK.edit = ""; LK.v = {}; renderMain(); toast(has ? "Saved." : "The link is ready. Copy it and send it."); }
    else if (c === "lkclose"){ if (!sure(b, "Click again to close the link")) return; b.disabled = true; const r = await TC.api("DELETE", to + "&kind=" + kind); if (S.cur !== sid) return; S.links = r; S.cl = null; LK.v = {}; renderMain(); toast("The link is closed. Nobody can answer through it any more."); }
  } catch(e){ if (e.status === 401) return signedOut(); b.disabled = false; toast(e.message || "This could not be saved. Check the connection."); }
}
/* What the client answered, on the KPI page of the cruise. For the office and the executives. Nothing shows for a cruise without a client survey. */
async function loadClient(){
  const sid = SID(); if (LK.cbusy === sid) return; LK.cbusy = sid;
  try { const r = await TC.api("GET", "client/answers?sid=" + encodeURIComponent(sid)); if (SID() === sid) S.cl = r; } catch(e){ if (e.status === 401) return signedOut(); if (SID() === sid) S.cl = {sid, link:null, answers:[]}; }
  LK.cbusy = ""; if (section === "feedback" && S.cl && (S.cl.link || S.cl.answers.length)) renderMain();
}
function clientHTML(){
  if (!LIVE() || TC.role === "ship" || !cruiseOf(S.cur) || cruiseOf(S.cur).kind === "draft") return "";
  if (!S.cl || S.cl.sid !== SID()){ loadClient(); return ""; }
  const A = S.cl.answers, l = S.cl.link; if (!l && !A.length) return "";
  const qs = []; for (const a of A) for (const x of a.answers) if (x.q && !qs.some(y => y.q === x.q && y.t === x.t)) qs.push({q:x.q, t:x.t});
  const block = k => { const got = A.map(a => ({a, x:a.answers.find(y => y.q === k.q && y.t === k.t)})).filter(o => o.x && o.x.v !== null && o.x.v !== ""), num = k.t !== "words", of = k.t === "ten" ? 10 : 5, avg = num && got.length ? got.reduce((s, o) => s + +o.x.v, 0) / got.length : null, who = o => `${esc(o.a.name || "No name given")}, ${esc(dayClock(o.a.at))}`;
    return `<div class="cs-q"><h3>${esc(k.q)}</h3>${!got.length ? `<p class="cw-hint">No answer to this one.</p>` : num ? `<p class="cs-n">${avg.toFixed(1)}<small>of ${of}, from ${got.length} ${got.length === 1 ? "answer" : "answers"}</small></p><ul>${got.map(o => `<li><b>${+o.x.v} of ${of}</b><small>${who(o)}</small></li>`).join("")}</ul>` : `<ul class="cs-w">${got.map(o => `<li><q>${esc(o.x.v)}</q><small>${who(o)}</small></li>`).join("")}</ul>`}</div>`; };
  return `<section class="cl-sv"><h2 class="h2">Client <em>survey</em></h2><p class="cw-hint">${A.length} ${A.length === 1 ? "answer" : "answers"} from the client who chartered the ship.${l ? ` The link ${l.open ? "is open until" : "closed"} ${esc(dayText(l.until))}.` : " The link is closed."} Not part of the guest numbers above.</p>${qs.length ? `<div class="cs-grid">${qs.map(block).join("")}</div>` : ""}</section>`;
}
let qrLoad = null;
const loadQr = () => qrLoad || (qrLoad = new Promise((ok, no) => { const s = document.createElement("script"); s.src = "lib/qrcode.min.js"; s.onload = ok; s.onerror = no; document.body.appendChild(s); }));
async function drawQr(){ try { await loadQr(); const el = $("#shQr"); if (!el || (el.dataset.url === shipUrl() && el.firstChild)) return; const q = window.qrcode(0, "M"); q.addData(shipUrl()); q.make(); el.innerHTML = q.createSvgTag({cellSize:8, margin:0, scalable:true}); el.dataset.url = shipUrl(); } catch(e){ const el = $("#shQr"); if (el) el.textContent = "The code could not be drawn. Use the link."; } }
const codeName = link => (S.ship && S.ship !== "connect" ? `transcend-${S.ship}-app-code.png` : "transcend-app-code.png");
async function saveQr(link){ try { await loadQr(); const q = window.qrcode(0, "M"); q.addData(link || shipUrl()); q.make(); const n = q.getModuleCount(), cell = 16, pad = 4 * cell, cv = document.createElement("canvas"); cv.width = cv.height = n * cell + pad * 2; const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = "#081A3D";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(pad + c * cell, pad + r * cell, cell, cell);
    const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = codeName(link); document.body.appendChild(a); a.click(); a.remove(); toast(`Saved as ${codeName(link)}.`); } catch(e){ toast("Saving pictures is blocked in this view."); } }

/* ---------- events ---------- */
const blankDay = () => ({port:"", country:"", img:"", arrive:"", aboard:"", depart:"", note:"", events:[]});
function onClick(ev){
  const b = ev.target.closest("[data-c]"); if (!b) return; const c = b.dataset.c;
  if (b.dataset.close && c !== "publish" && c !== "goto") TC.closeSheet();
  if (c === "fraud") return fraudDo(b);
  if (c === "nav"){ if (section === b.dataset.s) return; section = b.dataset.s; renderHead(); renderMain(null, true); }
  else if (c === "exit") TC.exit(true);
  else if (c === "fleet"){ S.fleet = b.dataset.v === "1"; renderMain(); }
  else if (c === "flcsv") fleetSheet(b);
  else if (c === "flship"){ S.fleet = false; if (b.dataset.v === S.ship) renderMain(null, true); else openShip(b.dataset.v); }
  else if (c === "ushipgo") uShipGo(b);
  else if (c === "shipadd" || c === "shipname") shipSave(b, c);
  else if (c === "keyset" || c === "keytest" || c === "keyrm" || c === "keybkoff" || c === "keybkon") keySheet(c.slice(3));
  else if (c === "keygo") keyGo(b);
  else if (c === "movego") moveGo(b);
  else if (c.startsWith("br")) brandClick(b, c);
  else if (c.startsWith("lk")) linkClick(b, c);
  else if (c === "dsel"){ dsel = +b.dataset.i; renderMain(); }
  else if (c === "addday"){ if (!sure(b, "Click again", b.querySelector("span"))) return; draft.days.push(blankDay()); dsel = draft.days.length - 1; changed(true, '[data-df="port"]', true); }
  else if (c === "rmday"){ if (!sure(b, "Click again to remove this day")) return; draft.days.splice(dsel, 1); dsel = Math.max(0, dsel - 1); changed(true); }
  else if (c === "cityai"){ if (ownCity(draft.days[dsel]) && !S.cityBusy && !sure(b, LIVE() && S.ai ? "Click again to replace this page" : "Click again to replace the photos")) return; cityAI(); }
  else if (c === "shipfind") shipFind();
  else if (c === "shiprm"){ if (!sure(b, "Click again to remove")) return; const d = draft.days[dsel]; delete d.shipLink; delete d.shipAddr; delete d.shipAt; delete d.shipAsked; delete d.shipNear; delete d.dockNote; delete d.dockUntil; changed(true); }
  else if (c === "cityrm"){ if (!sure(b, "Click again to remove")) return; delete draft.days[dsel].city; S.cityRev++; changed(true); }
  else if (c === "cityshot"){ const own = ownCity(draft.days[dsel]); if (!own) return; const src = b.dataset.src, list = own.photos || (own.photos = []), k = list.findIndex(x => x.src === src);
    if (k >= 0) list.splice(k, 1); else { const f = S.cityFound && S.cityFound.list.find(x => x.src === src); if (!f) return; if (list.length >= 6){ toast("Six photos at most. Take one out first."); return; } list.push({src:f.src, by:f.by, lic:f.lic, page:f.page}); }
    if (!S.cityFound || S.cityFound.key !== TC.portKey(draft.days[dsel].port)) S.cityFound = {key:TC.portKey(draft.days[dsel].port), list:[]};
    if (k >= 0 && !S.cityFound.list.some(x => x.src === src)) S.cityFound.list.push({src, by:b.title.split(", ")[0] || "", lic:b.title.split(", ").slice(1).join(", "), page:"", title:""});      /* a photo taken out stays in the row, so it can be put back */
    changed(true); }
  else if (c === "addev"){ const d = draft.days[dsel], last = d.events.filter(x => normTime(x.t)).sort((a,b) => a.t < b.t ? -1 : 1).pop(), e = {id:uid(), t: last && last.e ? last.e : "", e:"", title:"", venue:"", cat:"ship", note:""}; d.events.push(e); changed(true, `.er[data-id="${e.id}"] [data-f="${e.t ? "title" : "t"}"]`); }
  else if (c === "delev"){ if (!sure(b, "Click again to remove")) return; const id = b.closest(".er").dataset.id, d = draft.days[dsel]; d.events = d.events.filter(e => e.id !== id); changed(true); }
  else if (c === "publish"){ if (b.dataset.close) TC.closeSheet(); if (!dirty()){ toast("Everything is already published."); return; } setTimeout(() => publishSheet(), b.dataset.close ? 450 : 0); }
  else if (c === "publishgo") publishGo(b);
  else if (c === "bell") alertSheet();
  else if (c === "acct") acctSheet();
  else if (c === "chpass"){ TC.passwordSheet(false); }
  else if (c === "signout"){ TC.closeSheet(); TC.api("POST", "logout").catch(() => {}).then(() => { TC.store.user = null; draft = null; S.users = S.fb = null; TC.exit(); toast("Signed out."); }); }
  else if (c === "goto"){ TC.closeSheet(); if (b.dataset.s){ section = b.dataset.s; } else { section = "program"; dsel = +b.dataset.d || 0; } renderHead(); renderMain(null, true); }
  else if (c === "copy"){ try { navigator.clipboard.writeText(b.dataset.v).then(() => toast(b.dataset.ok || "Copied."), () => toast("Copying is blocked in this view.")); } catch(e){ toast("Copying is blocked in this view."); } }
  else if (c === "printcard"){ document.body.classList.add("printcard"); setTimeout(() => { window.print(); document.body.classList.remove("printcard"); }, 60); }
  else if (c === "saveqr") saveQr(b.dataset.v);
  else if (c === "uadd" || c === "ureset" || c === "uoff" || c === "uon") userAction(b, c);
  else if (c === "urolego") roleGo(b);
  else if (c === "opencruise") openCruise(b.dataset.sid);
  else if (c === "repmake") repMake(b);
  else if (c === "repcheck") $("#repFile").click();
  else if (c === "repget"){ repFile(b.dataset.id, b.dataset.name, b.dataset.kind).catch(e => toast(e.message)); }
  else if (c === "golive") openCruise(S.live || S.near, b.dataset.s || "feedback");
  else if (c === "eopick") $("#eoFile").click();
  else if (c === "eogo") eoGo(b);
  else if (c === "eolast") eoResult();
  else if (c === "glpick") $("#glFile").click();
  else if (c === "gledit"){ GL.edit = GL.saved.list.map(g => ({...g})); GL.look = []; GL.file = GL.saved.file || ""; renderMain(null, true); }
  else if (c === "glcancel"){ GL.edit = null; GL.look = []; renderMain(null, true); }
  else if (c === "gladd"){ GL.edit.unshift({name:"", room:""}); renderMain(null, true); const el = $('[data-gl="name"][data-i="0"]'); if (el) el.focus(); }
  else if (c === "glrm"){ GL.edit.splice(+b.dataset.i, 1); renderMain(null, true); }
  else if (c === "glsave") saveGuests(b);
  else if (c === "glshow"){ section = "guests"; renderHead(); renderMain(null, true); }
  else if (c === "crewnew"){ if (!sure(b, "Click again to sign out every crew phone")) return;
    TC.api("PUT", "crewcode?ship=" + encodeURIComponent(S.ship), {}).then(r => { GP.crew = r; GP.crewAt = Date.now(); renderMain(null, true); toast("Every crew phone is signed out."); }, e => { if (e.status === 401) signedOut(); else toast(e.message); }); }
  else if (c === "geshow"){ GP.show = b.dataset.v; renderMain(); }
  else if (c === "geadd"){ GP.ed = {isNew:true, name:"", room:"", alt:""}; GP.q = ""; renderMain(); const el = $('[data-ge="room"]'); if (el) el.focus(); }
  else if (c === "geedit" || c === "gemove"){ const g = GL.saved.list.find(x => x.id === b.dataset.id); if (!g) return; GP.ed = {id:g.id, name:g.name, room:g.room, alt:g.alt || ""}; renderMain(); const el = $(`[data-ge="${c === "gemove" ? "room" : "name"}"]`); if (el){ el.focus(); el.select(); } }
  else if (c === "gecancel"){ GP.ed = null; renderMain(); }
  else if (c === "gesave"){ const e = GP.ed, name = e.name.trim().replace(/\s+/g, " "), room = e.room.trim(), alt = e.alt.trim();
    if (!name || !/\d/.test(room)){ toast("A guest needs a name and a stateroom number."); return; }
    const l = GL.saved.list, other = l.find(x => x.id !== e.id && x.name.toLowerCase() === name.toLowerCase() && roomNums(x.room) === roomNums(room)); if (other){ toast("This guest is already in this stateroom."); return; }
    const old = !e.isNew && l.find(x => x.id === e.id), moved = old && roomNums(old.room) !== roomNums(room);
    const next = e.isNew ? [...l, {name, room, alt}] : l.map(x => x.id === e.id ? {...x, name, room, alt} : x);
    guestSave(b, next, e.isNew ? `Click again to add ${name}` : moved ? `Click again to move to ${roomNums(room)}` : "Click again to save", e.isNew ? `${name} added to ${roomNums(room)}.` : moved ? `${name} moved to ${roomNums(room)}.` : `${name} saved.`); }
  else if (c === "germ"){ const l = GL.saved.list, g = l.find(x => x.id === b.dataset.id); if (!g) return; if (l.length === 1){ toast("This is the last guest. Use Remove the whole list."); return; }
    guestSave(b, l.filter(x => x.id !== g.id), `Click again to remove ${g.name}`, `${g.name} removed. They can no longer sign in.`); }
  else if (c === "gloff"){ if (!sure(b, "Click again: the names are deleted, the app opens for everyone")) return; TC.api("DELETE", "guests?sid=" + encodeURIComponent(S.cur)).then(() => loadGuests(true)).then(() => toast("The guest list is deleted. The app opens for everyone."), e => { if (e.status === 401) signedOut(); else toast(e.message); }); }
  else if (c === "times") timesSheet(b.dataset.sid);
  else if (c === "timesgo") timesGo(b);
  else if (c === "tmearly"){ b.parentElement.querySelectorAll("button").forEach(o => o.setAttribute("aria-pressed", o === b)); }
  else if (c === "addcruise"){ if (!sure(b, "Click again to add a cruise")) return; if (saveT){ clearTimeout(saveT); saveT = null; pushDraft().then(newCruise); } else newCruise(); }
  else if (c === "rmcruise"){ if (!sure(b, "Click again to take it off the list")) return; const gone = cruiseOf(S.cur); clearTimeout(saveT); saveT = null;
    TC.api("DELETE", "cruises/" + encodeURIComponent(S.cur)).then(() => { S.cur = ""; S.sailings = null; try { sessionStorage.removeItem("tc-cruise"); } catch(e){} return loadWorkspace(false, true); })
      .then(() => { renderAll(); toast(`${gone ? cruiseLabel(gone) : "The cruise"} is off the list.`); }, e => { if (e.status === 401) signedOut(); else toast(e.message); }); }
  else if (c === "fbexample"){ S.example = !S.example; renderMain(null, true); }
  else if (c === "insexample"){ S.insExample = !S.insExample; renderMain(null, true); }
  else if (c === "fbprint"){ stampPrint(); window.print(); }
  else if (c === "fbcsv") fbSheet(b);
  else if (c === "fbdone"){ const id = b.closest(".q").dataset.id; TC.sheet("Follow up", `<div><h2 id="dlgTitle">Mark as <em>handled</em></h2><p class="lede">Your name and the time are saved with it.</p></div><div class="field"><label class="caps" for="fuNote">What was done, in a few words</label><textarea id="fuNote" placeholder="For example: spoke with the guest, room serviced again"></textarea></div><p class="err" id="err" role="alert"></p><button class="btn" data-c="fbsave" data-id="${esc(id)}">Save</button>`); }
  else if (c === "fbsave" || c === "fbreopen"){ if (c === "fbreopen" && !sure(b, "Click again to reopen")) return; const id = c === "fbsave" ? b.dataset.id : b.closest(".q").dataset.id, note = c === "fbsave" ? document.getElementById("fuNote").value : "";
    TC.api("PATCH", "feedback/" + id, {handled:c === "fbsave", note}).then(r => { for (const x of r.all || [r.feedback]){ const k = S.fb.findIndex(f => f.id === x.id); if (k >= 0) S.fb[k] = x; } S.open = new Set(S.fb.filter(f => f.kind !== "recommend" && f.rating <= 2 && !f.handledAt).map(f => f.set || f.id)).size; TC.closeSheet(); renderHead(); renderMain(); toast(c === "fbsave" ? "Marked as handled." : "Open again."); }, e => { if (e.status === 401) signedOut(); else toast(e.message); }); }
  else if (c === "discard"){ if (sure(b, "Click again")){
      if (fresh()){ /* a cruise that was never published: without its draft it is gone */
        clearTimeout(saveT); saveT = null; const gone = S.cur;
        TC.api("PUT", "draft", {sid:gone, draft:null, ver:S.draftVer}).catch(() => {}).then(() => { S.cur = ""; try { sessionStorage.removeItem("tc-cruise"); } catch(e){} return loadWorkspace(false, true); }).then(() => { section = me().sections.includes("settings") ? "settings" : me().sections[0]; renderAll(); toast("The new cruise was discarded."); }, e => { if (e && e.status === 401) signedOut(); });
        return; }
      draft = clone(P()); history = []; try { localStorage.removeItem(DKEY); } catch(e){} if (LIVE()) pushDraft(); renderAll(); toast(LIVE() ? "Back to the published version." : "Back to what guests see."); } }
  else if (c === "blank"){ if (!sure(b, "Click again to empty your draft")) return; history.push(JSON.stringify(draft)); if (!LIVE()) delete draft.sid; draft.days = [blankDay()]; dsel = 0; section = "program"; changed(true, null, true); toast(LIVE() ? "Empty draft ready. Add the days and events of this cruise." : "Empty draft ready. Add days, or drop your program on the page."); }
  else if (c === "loadsample"){ if (!sure(b, "Click again to replace your draft")) return; history.push(JSON.stringify(draft)); draft = TC.sample(); if (LIVE()) draft.sid = S.cur; dsel = 0; section = "program"; changed(true, null, true); toast("Sample program loaded into your draft."); }
  else if (c === "export"){ tidy(); const bad = validate(); if (bad){ toast(bad + " Fix it, then save the file."); return; } const out = clone(draft); out.rev = Date.now();
    const txt = "/* Transcend Connect daily program. One sailing. The website shows the file named program.js. */\nwindow.TC_PROGRAM = " + JSON.stringify(out, null, 1) + ";\n";
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], {type:"text/javascript"})); a.download = "program.js"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast("Saved as program.js."); } catch(e){ toast("Saving files is blocked in this view."); } }
  else if (c === "import"){ if (!sure(b, "Click again, it replaces your draft")) return; $("#sfFile").click(); }
  else if (c === "fbai") send("Summarize the guest feedback so far: what guests love, what needs attention, and three actions for the team today.");
  else if (c === "aihide"){ aiOpen = false; renderLog(); }
  else if (c === "aiclear"){ if (busy) return; msgs = []; chat = []; docs = []; aiImgs = []; renderLog(); }
  else if (c === "aiok") cardGo(b);
  else if (c === "aino"){ const m = msgs[+b.dataset.i], x = m && m.cards[+b.dataset.k]; if (x && x.state !== "busy"){ x.state = "no"; renderLog(); } }
  else if (c === "aimore"){ const m = msgs[+b.dataset.i]; if (m){ const l = $("#aiLog"), y = l.scrollTop; m.all = true; renderLog(); l.scrollTop = y; } }
  else if (c === "attach") $("#aiFile").click();
  else if (c === "rmfile"){ files.splice(+b.dataset.i, 1); renderFiles(); }
  else if (c === "send") send($("#aiText").value);
  else if (c === "stop"){ if (busy) busy.ctl.abort(); }
  else if (c === "sug"){ if (b.dataset.t === "file") $("#aiFile").click(); else send(b.dataset.t); }
  else if (c === "undo"){ const m = msgs[+b.dataset.i]; if (!m || !m.undo || busy) return; if (m.undo.sid !== S.cur){ toast("These changes are on another cruise. Open that cruise first."); return; } if (msgs.slice(+b.dataset.i + 1).some(x => x.undo && !x.undone && x.undo.sid === S.cur) && !sure(b, "Click again: newer changes go back too")) return; draft = JSON.parse(m.undo.draft); for (const x of msgs.slice(+b.dataset.i)) if (x.undo && x.undo.sid === S.cur) x.undone = true; changed(true); renderLog(); toast("Undone."); }
}
const valOf = el => el.isContentEditable ? el.textContent.replace(/\s*\n\s*/g, " ") : el.value;
function onInput(ev){
  const el = ev.target;
  if (el.id === "aiText"){ el.style.height = "auto"; el.style.height = Math.min(150, el.scrollHeight) + "px"; return; }
  if (el.isContentEditable && el.children.length) el.textContent = el.textContent;
  /* Typing changes the page without drawing it again. The next drawing therefore compares field by field, so a field
     that was typed in goes back to what the draft says (after Discard, say) instead of keeping what was typed. */
  { const m = $("#cwMain"); if (m && m.contains(el)) m._h = null; }
  if (el.dataset.br){ brandType(el); return; }
  if (el.dataset.lk){ LK.v[el.dataset.lk] = el.value; return; }
  if (el.dataset.ge){ if (GP.ed) GP.ed[el.dataset.ge] = el.value; return; }
  if (el.id === "gpQ"){ GP.q = el.value; clearTimeout(GP.t); GP.t = setTimeout(() => { renderMain(); const q = $("#gpQ"); if (q){ q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 180); return; }
  if (el.dataset.gl){ const g = GL.edit && GL.edit[+el.dataset.i]; if (g){ g[el.dataset.gl] = el.value; const tr = el.closest("tr"); if (tr) tr.classList.toggle("bad", !g.name.trim() || !/\d/.test(g.room)); } return; }
  if (el.dataset.df){ const d = draft.days[dsel]; d[el.dataset.df] = valOf(el); if (el.dataset.df === "port" && d.img !== "none") d.img = ""; if (/^ship/.test(el.dataset.df)){ delete d.shipAt; delete d.shipAsked; delete d.shipNear; const f = $("[data-c=shipfind]"); if (f) f.disabled = !(d.shipLink || d.shipAddr); } changed(false); }
  else if (el.dataset.cf){ const own = ownCity(draft.days[dsel]), k = el.dataset.cf; if (!own) return;
    if (k === "lead") own.lead = str(el.textContent, 300);
    else if (k === "know") own.know = el.value.split("\n").map(x => str(x, 320)).filter(Boolean).slice(0, 6);
    else own.see = el.value.split("\n").map(x => { const i = x.indexOf(":"); return i > 0 ? [str(x.slice(0, i), 80), str(x.slice(i + 1), 320)] : [str(x, 80), ""]; }).filter(x => x[0]).slice(0, 6);
    changed(false); }
  else if (el.dataset.f){ const r = el.closest(".er"), e = r && draft.days[dsel].events.find(x => x.id === r.dataset.id); if (e){ e[el.dataset.f] = valOf(el); changed(false); } }
  else if (el.dataset.sf === "pulse"){ if (el.value === "") delete draft.pulse; else draft.pulse = Math.max(0, Math.round(+el.value) || 0); changed(false); }
  else if (el.dataset.sf){ const k = el.dataset.sf; draft[k] = k === "guests" ? (el.value === "" ? null : Math.max(0, Math.round(+el.value) || 0)) : k === "start" ? (ISO.test(el.value) ? el.value : null) : k === "from" || k === "until" ? normTime(el.value) : el.value; changed(false); }
}
/* where the keyboard is going next, so a redraw can put it back */
const sel = el => !el || !el.dataset ? null : el.dataset.df ? `[data-df="${el.dataset.df}"]` : el.dataset.f && el.closest(".er") ? `.er[data-id="${el.closest(".er").dataset.id}"] [data-f="${el.dataset.f}"]` : null;
function onFocusOut(ev){
  const el = ev.target; if (!el.isContentEditable) return;
  const now = el.textContent; if (now !== now.trim()) el.textContent = now.trim();
  if ((el.dataset.df === "port" || el.dataset.df === "country") && before !== now){ draft.days[dsel][el.dataset.df] = str(now, 60); renderMain(sel(ev.relatedTarget)); }
}
function openSailing(file){
  const r = new FileReader();
  r.onload = () => { try { let t = String(r.result).replace(/^\s*\/\*[\s\S]*?\*\/\s*/, "").replace(/^\s*window\.TC_PROGRAM\s*=\s*/, "").replace(/;\s*$/, ""); const p = JSON.parse(t);
      if (!p || !Array.isArray(p.days) || !p.days.length) throw 0;
      history.push(JSON.stringify(draft)); draft = {...(LIVE() ? {sid:S.cur} : TC.slug(p.sid) ? {sid:TC.slug(p.sid)} : {}), title:str(p.title, 80), name:str(p.name, 80), start:ISO.test(p.start||"") ? p.start : null, from:normTime(p.from), until:normTime(p.until), ...(draft.early === true ? {early:true} : {}), ...(Number.isInteger(draft.pulse) ? {pulse:draft.pulse} : {}), guests:Number.isFinite(+p.guests) && p.guests !== null && p.guests !== "" ? Math.max(0, Math.round(+p.guests)) : null, days:p.days.slice(0, 30).map(d => { const x = mkDay(d, []); if (IMGS.includes(d.img) || d.img === "none") x.img = d.img; if (str(d.by)) x.by = str(d.by, 60); for (const k of ["shipLink","shipAddr","shipAt"]) if (str(d[k])) x[k] = str(d[k], 600); return x; })};
      dsel = 0; section = "program"; changed(true, null, true); toast(`Cruise file opened in your draft: ${draft.days.length} days. Publish when it is right.`);
    } catch(e){ toast("That file is not a cruise file."); } };
  r.readAsText(file);
}
function onChange(ev){
  const el = ev.target;
  if (el.dataset.u === "role"){ roleSheet(el); return; }
  if (el.dataset.u === "ship"){ uShipSheet(el); return; }
  if (el.dataset.lk){ LK.v[el.dataset.lk] = el.value; return; }
  if (el.id === "uRole"){ const us = $("#uShip"); if (us) us.closest(".field").hidden = el.value !== "ship"; return; }      /* only the ship team belongs to one ship */
  if (el.id === "sfFile"){ if (el.files[0]) openSailing(el.files[0]); el.value = ""; return; }
  if (el.id === "repFile"){ if (el.files[0]) repCheck(el.files[0]); el.value = ""; return; }
  if (el.id === "glFile"){ if (el.files[0]) readGuests(el.files[0]); el.value = ""; return; }
  if (el.id === "eoFile"){ if (el.files[0]) eoRead(el.files[0]); el.value = ""; return; }
  if (el.dataset.c2 === "cruise"){ openCruise(el.value); return; }
  if (el.dataset.c2 === "ship"){ openShip(el.value); return; }
  if (el.dataset.c2 === "moveship"){ moveSheet(el); return; }
  if (el.dataset.br){ if (el.type === "color") brDraw(); return; }
  if (el.id === "brFile"){ if (el.files[0]) brandLogo(el.files[0]); el.value = ""; return; }
  if (el.dataset.c2 === "fbday"){ fbDay = el.value; renderMain(); }
  else if (el.dataset.df === "img" || el.dataset.f === "t") renderMain(sel(document.activeElement) || sel(el));
}

TC.crewStart = async function(){
  if (!mounted){ mount(); mounted = true; document.getElementById("dlg").addEventListener("click", onClick); }
  if (LIVE()){
    BR.edit = null; LK.v = {}; LK.edit = ""; S.links = null; S.cl = null; S.users = null; S.aikey = null; S.fb = null; S.ins = null; S.reports = null; S.sailings = null; S.cur = ""; S.example = S.insExample = false;
    const quiet = p => p.catch(() => null), can = k => me().sections.includes(k), q = encodeURIComponent(pref());
    /* The numbers are asked for at the same moment as the workspace, for the cruise that was open last time (none: the one guests see). */
    const extra = Promise.all([quiet(TC.api("GET", "feedback?sid=" + q)), quiet(TC.api("GET", "sailings")), can("team") ? quiet(TC.api("GET", "users")) : null, can("insights") ? quiet(TC.api("GET", "insights?sid=" + q)) : null]);
    try { await loadWorkspace(true); } catch(e){ if (e.status === 401 || e.status === 403){ TC.exit(); location.hash = ""; location.hash = "#crew"; return false; } draft = draft || clone(TC.program); toast("The server could not be reached. You see the last program this device has."); }
    /* Numbers of another cruise are never shown: if the answer is about a different cruise than the one that is open, it is dropped and asked again when its page opens. */
    const take = ([f, s, u, i]) => { if (f && !S.fb && f.sid === SID()){ S.fb = f.feedback; S.part = f.part || null; } if (s && !S.sailings) S.sailings = s.sailings; if (i && !S.ins && i.sid === SID()) S.ins = i; if (u && !S.users) S.users = u.users; };
    /* the workspace does not wait long for the pages behind the first one: what is late simply lands when it arrives */
    const first = me().sections.includes(section) ? section : me().sections[0], got = first === "program" ? await Promise.race([extra, new Promise(r => setTimeout(r, 300))]) : await extra;
    if (got) take(got); else extra.then(r => { take(r); if (draft && document.body.classList.contains("crewmode")){ renderHead(); if (section !== "program" && section !== "settings") renderMain(); } });
  } else if (!draft){ draft = clone(TC.program); try { const s = JSON.parse(localStorage.getItem(DKEY)), d = s && s.draft; if (d && Array.isArray(d.days) && d.days.length && s.base === (+P().rev || 0)) draft = d; } catch(e){} }
  if (!me().sections.includes(section)) section = me().sections[0];
  msgs = []; chat = []; files = []; docs = []; aiImgs = []; aiOpen = false; shownSec = null; mainJob = null;
  /* the photo of the first screen is fetched before the workspace is shown, so it is there from the first frame */
  if (section === "program"){ const k = TC.imgOf(draft.days[Math.min(dsel, draft.days.length - 1)] || {}); if (k) await Promise.race([TC.pic(k), new Promise(r => setTimeout(r, 600))]); }
  renderAll();
  if (me().sections.includes("share")) loadQr().catch(() => { qrLoad = null; });
  return true;
};
})();
