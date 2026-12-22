"""More than one cruise, and the official reports. A second cruise is added beside the one that is running: guests keep
seeing the running one, every cruise keeps its own program and numbers, the numbers never stand under the wrong name,
and a report can be made, downloaded and checked: the issued file is genuine, the same file with one byte changed is not."""
import os, sys, json, tempfile, time, hashlib
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
MAGIC = "2026-12-05-magic"
def until(pg, expr, ms=9000):
    end = time.time() + ms / 1000
    while time.time() < end:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        pg.wait_for_timeout(150)
    return False
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    c = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block", accept_downloads=True); pg = c.new_page(); pg.clock.set_system_time("2026-12-08T08:00:00Z")      # the day the local server lives on, so the dates of the test cruises do not grow old
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    sent = []; pg.on("request", lambda r: sent.append(r.method + " " + r.url.split("/api/")[1].split("?")[0]) if "/api/" in r.url and r.method != "GET" else None)
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    # what guests did on the running cruise: four ratings and six phones, sent the way a guest phone sends them (no login)
    g = br.new_context().request
    for i, (r, t, x) in enumerate([(5, "Food and dining", "Lovely dinner"), (4, "Service and crew", ""), (2, "Stateroom and cleanliness", "Room was cold"), (5, "Entertainment", "Great show")]):
        g.post(B + "/api/feedback", headers=H, data=json.dumps({"rating": r, "topic": t, "text": x, "day": 3, "sid": MAGIC, "cid": f"cruises-{i:04d}-aaaa"}))
    for i in range(6):
        g.post(B + "/api/track", headers={"origin": B, "content-type": "text/plain"}, data=json.dumps({"sid": MAGIC, "dev": f"dev-{i:04d}-abcdefgh", "form": "phone", "app": i % 2 == 0,
            "events": [{"k": "open", "d": "2026-12-08", "h": 9}, {"k": "tab", "n": "route", "d": "2026-12-08", "h": 9}, {"k": "event", "n": "Mulled Wine Masterclass", "r": "a", "d": "2026-12-08", "h": 18}]}))
    api = lambda path: pg.request.get(B + "/api/" + path).json()
    txt = lambda sel: pg.inner_text(sel).strip()
    low = lambda sel: txt(sel).lower()
    nav = lambda s: (pg.click(f"#cwNav [data-s={s}]"), pg.wait_for_timeout(700))
    two = lambda sel: (pg.click(sel), pg.wait_for_timeout(250), pg.click(sel), pg.wait_for_timeout(900))
    wide = lambda: pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1200)

    # ---------- one cruise: the way the site runs today ----------
    a = api("program"); ok("one cruise: guests get the cruise that came with the app, straight from their phone", a["sid"] == MAGIC and a["program"] is None and a["ver"] == 0, a)
    ok("one cruise: the workspace names the open cruise and says guests see it", "christmas spectacular" in low("#cwCruise") and "guests see this cruise now" in low("#cwCruise") and pg.locator("#cwCruise [data-c2=cruise]").count() == 0, txt("#cwCruise"))
    nav("settings")
    ok("one cruise: the list has one line, running, seen by guests", pg.locator(".mx.cruises tbody tr").count() == 1 and "running, guests see it now" in low(".mx.cruises tbody"), txt(".mx.cruises tbody"))
    ok("the cruise guests see cannot be taken off the list", pg.locator("[data-c=rmcruise]").count() == 0)

    # ---------- a second cruise is added ----------
    sent.clear(); pg.click("[data-c=addcruise]"); pg.wait_for_timeout(300)
    ok("add a cruise: the first click only asks", "click again to add a cruise" in low("[data-c=addcruise]") and pg.locator(".mx.cruises tbody tr").count() == 1 and not sent, [low("[data-c=addcruise]"), sent])
    pg.click("[data-c=addcruise]"); pg.wait_for_timeout(900)
    ok("add a cruise: the second click opens a new, empty cruise as a draft", pg.locator(".mx.cruises tbody tr").count() == 2 and pg.input_value("#sfTitle") == "" and "not published yet" in low("#cwCruise"), txt("#cwCruise"))
    ok("a new cruise comes with the standard swap: it starts at 12:00 PM and ends at 12:00 PM", pg.input_value("#sfFrom") == "12:00" and pg.input_value("#sfUntil") == "12:00", [pg.input_value("#sfFrom"), pg.input_value("#sfUntil")])
    two("[data-c=loadsample]"); nav("settings")
    pg.fill("#sfTitle", "Rhine in Spring"); pg.fill("#sfName", "Spring FAM, travel agents"); pg.fill("#sfStart", "2026-12-13"); pg.fill("#sfGuests", "60"); pg.fill("#sfFrom", "14:00"); pg.fill("#sfUntil", "10:00"); pg.wait_for_timeout(1900)
    opts = pg.locator("#cwCruise [data-c2=cruise] option").all_inner_texts()
    ok("the new cruise reads by its internal name and its times, right away", len(opts) == 2 and "Spring FAM, travel agents, Dec 13, 2026, 2:00 PM to Dec 20, 2026, 10:00 AM, not published yet" in opts[1], opts)
    ok("the running cruise stands first, the new one after it", "Christmas Spectacular" in opts[0] and "guests see it now" in opts[0], opts)
    w = api("workspace"); new = [x for x in w["cruises"] if x["sid"] != MAGIC][0]; NEW = new["sid"]
    ok("the draft of the new cruise is saved on the server, as a draft", new["kind"] == "draft" and new["draft"] and w["live"] == MAGIC and api("workspace?cruise=" + NEW)["cruise"] == NEW, new)
    ok("guests still get the running cruise", api("program")["sid"] == MAGIC)
    pg.screenshot(path=SHOTS + "cruises_new.png")

    # ---------- publish: the sheet says when guests will see it ----------
    sent.clear(); pg.click("#cwPublish"); pg.wait_for_timeout(800); sheet = low("#dlg")
    ok("publish a coming cruise: the sheet says guests do not see it yet, and from when they will", "guests do not see this cruise yet" in sheet and "sun, dec 13, 2026, 2:00 pm" in sheet and "new cruise: 8 days" in sheet, sheet[:400])
    ok("publish a coming cruise: no warning when the dates do not overlap", "overlap" not in sheet and "yes, publish now" in sheet, sheet[-300:])
    pg.click("[data-c=publishgo]"); pg.wait_for_timeout(1500)
    ok("publish a coming cruise: it says from when guests see it", "guests see this cruise from sun, dec 13, 2:00 pm" in low("#cwToast") and "PUT program" in sent, [low("#cwToast"), sent])
    ok("the line at the top tells the truth about a cruise guests do not see yet", "guests see it from sun, dec 13, 2:00 pm" in low("#cwNote") or low("#cwNote").startswith("published"), txt("#cwNote"))
    ok("the line at the top never says guests see this version", "guests see the version" not in low("#cwNote"), txt("#cwNote"))
    w = api("workspace"); L = {x["sid"]: x for x in w["cruises"]}
    ok("two cruises: each with its own times and state", L[MAGIC]["state"] == "running" and L[NEW]["state"] == "coming" and L[NEW]["kind"] == "published" and [L[NEW]["a"], L[NEW]["b"]] == ["2026-12-13T14:00", "2026-12-20T10:00"] and L[NEW]["name"] == "Spring FAM, travel agents", L)
    ok("guests keep the running cruise after the publish", api("program")["sid"] == MAGIC and w["live"] == MAGIC)

    # ---------- an overlap is pointed out before it goes live ----------
    nav("settings"); pg.fill("#sfStart", "2026-12-12"); pg.fill("#sfFrom", "11:00"); pg.wait_for_timeout(1900); pg.click("#cwPublish"); pg.wait_for_timeout(800)      # an hour before the running cruise ends
    ok("dates that overlap another cruise: the publish sheet points it out", "the dates overlap with" in low("#dlg") and "publish anyway" in low("#dlg"), low("#dlg")[:500])
    ok("with two cruises the publish sheet names the cruise it is about", "spring fam, travel agents" in low("#dlg"))
    ok("still coming: the sheet says guests do not see it yet", "guests do not see this cruise yet" in low("#dlg"))
    pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(600)
    # new dates can put a cruise in front of guests at once. The sheet says so before anything is live.
    pg.fill("#sfStart", "2026-12-07"); pg.wait_for_timeout(1900); pg.click("#cwPublish"); pg.wait_for_timeout(800)
    ok("dates that make it the running cruise: the sheet says guests see it as soon as it is published", "with these dates this cruise is running, so guests see it as soon as you publish" in low("#dlg"), low("#dlg")[:400])
    pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(600); two("#cwDiscard")
    w = api("workspace?cruise=" + NEW); nav("settings")
    ok("discard: the cruise is back to what was published", (w["draft"] or {}).get("draft") is None and pg.input_value("#sfStart") == "2026-12-13" and pg.input_value("#sfFrom") == "14:00", [w["draft"], pg.input_value("#sfStart"), pg.input_value("#sfFrom")])

    # and the other way round: dates that take the running cruise away from guests
    pg.select_option("#cwCruise [data-c2=cruise]", MAGIC); pg.wait_for_timeout(1200); nav("settings")
    pg.fill("#sfStart", "2026-12-21"); pg.wait_for_timeout(1900); pg.click("#cwPublish"); pg.wait_for_timeout(800)
    ok("dates that move the running cruise away: the sheet says guests no longer see it and get the welcome page", "with these dates guests no longer see this cruise. they see the welcome page instead" in low("#dlg"), low("#dlg")[:400])
    pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(600); two("#cwDiscard"); nav("settings")
    ok("discard: the running cruise has its dates back, and guests never saw a change", pg.input_value("#sfStart") == "2026-12-05" and api("program")["sid"] == MAGIC, pg.input_value("#sfStart"))

    # ---------- every cruise has its own numbers ----------
    nav("feedback"); until(pg, "!!document.querySelector('#cwMain h1')")
    ok("running cruise: its ratings", "4.0 of 5" in txt("#cwMain h1").replace("\n", " "), txt("#cwMain h1"))
    rows = pg.locator(".mx.sail tbody tr"); t0 = rows.nth(0).inner_text(); t1 = rows.nth(1).inner_text()
    ok("cruise by cruise: one line per cruise, in the order they sail", rows.count() == 2 and "Christmas Spectacular" in t0 and "Spring FAM, travel agents" in t1, [t0, t1])
    ok("cruise by cruise: ratings, average and satisfied of the running cruise", "4.0" in t0 and "75%" in t0 and "guests see it now" in t0, t0)
    ok("cruise by cruise: the admin also sees devices and opens", "DEVICES" in txt(".mx.sail thead").upper() and "\t6" in t0.replace("\n", "\t"), [txt(".mx.sail thead"), t0])
    ok("cruise by cruise: a cruise without ratings shows n/a, not a made-up zero average", "n/a" in t1, t1)
    pg.screenshot(path=SHOTS + "cruises_kpis.png", full_page=True)
    pg.click(".mx.sail [data-c=opencruise]"); pg.wait_for_timeout(1500)
    ok("a click on the other cruise opens it, with its own numbers: none yet", "4.0" not in txt("#cwMain h1") and "coming" in low("#cwCruise .cs"), [txt("#cwMain h1"), txt("#cwCruise .cs")])
    nav("insights"); until(pg, "!!document.querySelector('#cwMain h1')")
    ok("coming cruise: no guest activity", "no guest activity" in low("#cwMain h1"), txt("#cwMain h1"))
    pg.select_option("#cwCruise [data-c2=cruise]", MAGIC); until(pg, "/opened/.test((document.querySelector('#cwMain h1') || {}).textContent || '')")
    ok("back on the running cruise: its own activity, six opens", "6 times" in txt("#cwMain h1").replace("\n", " "), txt("#cwMain h1"))
    pg.select_option("#cwCruise [data-c2=cruise]", NEW); until(pg, "/No guest/.test((document.querySelector('#cwMain h1') || {}).textContent || '')")
    ok("and the numbers of one cruise never stand under the name of another", "no guest activity" in low("#cwMain h1"), txt("#cwMain h1"))
    pg.select_option("#cwCruise [data-c2=cruise]", MAGIC); pg.wait_for_timeout(1200)

    # ---------- the official report ----------
    nav("feedback"); until(pg, "!!document.querySelector('[data-c=repmake]')")
    ok("no report yet: it says so", "no official report" in low("#cwMain"))
    sent.clear()
    with pg.expect_download() as d: pg.click("[data-c=repmake]")
    f1 = os.path.join(tempfile.gettempdir(), "tc-report.pdf"); d.value.save_as(f1); raw = open(f1, "rb").read(); pg.wait_for_timeout(600)
    reg = api("reports?sid=" + MAGIC)["reports"]
    ok("make the report: it gets a number and goes into the register", len(reg) == 1 and reg[0]["number"] == "TC-2026-0001" and reg[0]["kind"] == "feedback" and reg[0]["by"] == "Probe Admin", reg)
    ok("make the report: the file comes down as a PDF named after its number", d.value.suggested_filename.startswith("TC-2026-0001") and d.value.suggested_filename.endswith(".pdf") and raw[:5] == b"%PDF-", d.value.suggested_filename)
    ok("the downloaded file is exactly the one in the register (SHA-256)", hashlib.sha256(raw).hexdigest() == reg[0]["fileHash"], [hashlib.sha256(raw).hexdigest(), reg[0]["fileHash"]])
    ok("the register on the page lists it", "TC-2026-0001" in txt(".mx.reg") and "Probe Admin" in txt(".mx.reg") and reg[0]["fileHash"][:16] in txt(".mx.reg"), txt(".mx.reg"))
    pg.set_input_files("#repFile", f1); until(pg, "!!document.querySelector('#dlg[open]')")
    ok("check the issued file: genuine, with its number, cruise and who issued it", "this report is genuine" in low("#dlg") and "TC-2026-0001" in txt("#dlg") and "Christmas Spectacular" in txt("#dlg") and "Probe Admin" in txt("#dlg") and reg[0]["fileHash"][:32] in txt("#dlg"), txt("#dlg"))
    ok("the check sends the fingerprint only, never the file", sent.count("POST reports/check") == 1, sent)
    pg.screenshot(path=SHOTS + "cruises_genuine.png"); pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(600)
    bent = bytearray(raw); bent[len(bent) // 2] ^= 1; f2 = os.path.join(tempfile.gettempdir(), "tc-report-changed.pdf"); open(f2, "wb").write(bent)
    pg.set_input_files("#repFile", f2); until(pg, "!!document.querySelector('#dlg[open]')")
    ok("check the same file with one byte changed: not in the register", "not in the register" in low("#dlg") and "genuine" not in low("#dlg"), txt("#dlg"))
    pg.screenshot(path=SHOTS + "cruises_changed.png"); pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(600)
    nav("insights"); until(pg, "!!document.querySelector('[data-c=repmake]')")
    with pg.expect_download() as d: pg.click("[data-c=repmake]")
    f3 = os.path.join(tempfile.gettempdir(), "tc-insights.pdf"); d.value.save_as(f3); pg.wait_for_timeout(600); reg = api("reports?sid=" + MAGIC)["reports"]
    ok("insights report: its own number, kind and file", reg[0]["number"] == "TC-2026-0002" and reg[0]["kind"] == "insights" and hashlib.sha256(open(f3, "rb").read()).hexdigest() == reg[0]["fileHash"], reg[0])
    ok("each page lists its own kind of report", "TC-2026-0002" in txt(".mx.reg") and "TC-2026-0001" not in txt(".mx.reg"), txt(".mx.reg"))
    ok("the activity list says who made which report", any(x["kind"] == "report" and x["detail"].startswith("TC-2026-0001") for x in api("workspace")["activity"]))

    # ---------- an executive on a phone: reads, compares, makes and checks reports, changes nothing ----------
    code = pg.request.post(B + "/api/users", headers=H, data=json.dumps({"name": "Kim Exec", "email": "kim@transcend.test", "role": "executive"})).json()["code"]
    e = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, service_workers="block", accept_downloads=True); ep = e.new_page(); ep.on("pageerror", lambda x: errs.append(str(x)))
    ep.request.post(B + "/api/login", headers=H, data=json.dumps({"email": "kim@transcend.test", "password": code})); ep.request.post(B + "/api/password", headers=H, data=json.dumps({"current": code, "next": "kim-exec-pass-2026"}))
    ep.goto(B + "/#crew"); ep.wait_for_selector("body.crewmode", timeout=9000); until(ep, "!!document.querySelector('.mx.sail')")
    et = lambda sel: ep.inner_text(sel)
    ok("executive: sees both cruises and can choose", ep.locator("#cwCruise [data-c2=cruise] option").count() == 2 and "KPI" in et("#cwNav").upper() and "KPIS" not in et("#cwNav").upper() and "CRUISES" not in et("#cwNav").upper(), et("#cwNav"))
    ok("executive: the comparison and the register are there", ep.locator(".mx.sail tbody tr").count() == 2 and "TC-2026-0001" in et(".mx.reg"))
    ok("executive on a phone: nothing runs off the side", ep.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0)
    ok("executive: no button that adds, changes or removes a cruise", ep.locator("[data-c=addcruise], [data-c=rmcruise], #sfTitle").count() == 0 and ep.locator("#cwPublish:visible").count() == 0)
    with ep.expect_download() as d: ep.click("[data-c=repmake]")
    ep.wait_for_timeout(600); ok("executive: makes an official report", d.value.suggested_filename.startswith("TC-2026-0003"), d.value.suggested_filename)
    ep.screenshot(path=SHOTS + "cruises_exec_phone.png", full_page=True); e.close()

    # ---------- widths: the new pages fit ----------
    for wd in (390, 768, 1100, 1366):
        pg.set_viewport_size({"width": wd, "height": 900}); pg.wait_for_timeout(300)
        for s in ("settings", "feedback", "insights"):
            nav(s); pg.wait_for_timeout(500)
            ok(f"{wd}px, {s}: nothing runs off the side", wide() <= 0, wide())
    pg.set_viewport_size({"width": 1366, "height": 900})

    # ---------- taking a cruise off the list ----------
    pg.select_option("#cwCruise [data-c2=cruise]", NEW); pg.wait_for_timeout(1200); nav("settings"); sent.clear()
    pg.click("[data-c=rmcruise]"); pg.wait_for_timeout(300)
    ok("take a cruise off the list: the first click only asks", "click again to take it off the list" in low("[data-c=rmcruise]") and not sent, [low("[data-c=rmcruise]"), sent])
    pg.click("[data-c=rmcruise]"); pg.wait_for_timeout(1500)
    w = api("workspace")
    ok("take a cruise off the list: it is gone, the running cruise is open again", [x["sid"] for x in w["cruises"]] == [MAGIC] and pg.locator(".mx.cruises tbody tr").count() == 1 and pg.locator("#cwCruise [data-c2=cruise]").count() == 0, [x["sid"] for x in w["cruises"]])
    ok("guests never noticed any of it", api("program") == a, api("program"))
    ok("the reports of the running cruise are still in the register", len(api("reports?sid=" + MAGIC)["reports"]) == 3)
    ok("no errors on the page", not errs, errs[:3])
    br.close()
print("ALL PASSED" if ok_all else "SOME FAILED"); sys.exit(0 if ok_all else 1)
