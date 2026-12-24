"""The Event Order: the team chooses the Excel file of a cruise and the program is built from it as a draft. The file is
read in the browser. Only the Itinerary and the Day tabs are opened, never a tab with guests on it. Dates, ports, times,
venues and titles are copied exactly. The AI (a stand-in here) only marks what is for guests. What was left out and what
should be looked at is listed. Nothing reaches guests until the team publishes."""
import os, sys, json, tempfile, time, datetime
from playwright.sync_api import sync_playwright
from openpyxl import Workbook
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
MAGIC = "2026-12-05-magic"; TMP = tempfile.gettempdir()
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:500]) if (extra != "" and not cond) else ""))
def until(pg, expr, ms=9000):
    end = time.time() + ms / 1000
    while time.time() < end:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        pg.wait_for_timeout(150)
    return False

# ---------- an Event Order the way the team keeps it: an Itinerary tab, tabs with people on them, one tab per day ----------
T = datetime.time; D = datetime.date; SECRET = ["Zebedee Quillfeather", "Stateroom 317", "Ottoline Brackwater"]
def event_order(path, agenda_head=("START", "END", "VENUE", "EVENT/ITEM", "NOTES"), with_itinerary=True):
    wb = Workbook(); ws = wb.active; ws.title = "Itinerary"
    if not with_itinerary: ws.title = "Cover"; ws["B2"] = "EVENT ORDER"
    else:
        ws["B2"] = "VOYAGE ITINERARY"; ws.append([]); ws.append([None, "DATE", "DAY", "PORT", "ARRIVE ", "DEPART", "DOCK", "NOTES"])
        for n, (d, port, a, dep) in enumerate([(D(2027, 3, 6), "Basel (Rhine)", None, T(18, 0)), (D(2027, 3, 7), "Strasbourg", T(8, 0), T(13, 0)), (D(2027, 3, 7), "Speyer", T(19, 30), None), (D(2027, 3, 8), "Cologne", T(7, 0), None)], 1):
            ws.append([n, d, d.strftime("%A"), port, a, dep, "Quay " + str(n)])
        for r in ws.iter_rows(min_row=5, max_row=8):
            r[1].number_format = "d-mmm-yy"; r[4].number_format = "h:mm"; r[5].number_format = "h:mm"
    for name in ("Profiles", "Manifest", "Rooming List"):
        m = wb.create_sheet(name); m.append(["NAME", "STATEROOM", "NOTES"]); m.append([SECRET[0], SECRET[1], "Vegetarian"]); m.append([SECRET[2], "Stateroom 402", "Birthday on day 2"])
    hid = wb.create_sheet("Day 9"); hid.sheet_state = "hidden"; hid.append([None, "START", "END", "VENUE", "EVENT/ITEM"]); hid.append([None, T(9, 0), None, "Lobby", "Hidden day that must not be read"])
    def day(name, facts, rows):
        ws = wb.create_sheet(name); ws.append([]); 
        for k, v in facts: ws.append([None, k, v])
        ws.append([]); ws.append([None, "AGENDA"]); ws.append([None, *agenda_head])
        for r in rows: ws.append([None, *r])
        for r in ws.iter_rows(min_row=len(facts) + 5):
            for c in r[1:3]:
                if isinstance(c.value, datetime.time) or c.value == 1: c.number_format = "h:mm"      # midnight at the end of an evening is kept by Excel as one whole day
    day("Day 1 (Embark)", [("DAY:", "SATURDAY"), ("DATE:", "6 MAR"), ("PORT:", "BASEL (RHINE)"), ("ARRIVE:", None), ("DEPART:", "1800")], [
        (T(12, 0), T(14, 0), "The Restaurant", "Lunch", None),
        (T(13, 0), T(13, 30), "Parlor", "Transcend team meeting", "Hotel Manager and " + SECRET[2]),
        (T(15, 0), None, "Gangway", "General Boarding Begins", None),
        (T(17, 15), T(17, 45), "Main Lounge", "Safety Drill", "All guests. Bring your life jacket."),
        (None, None, "Reception", "Luggage delivery to staterooms", None),
        (T(19, 0), T(21, 0), "The Restaurant", "Welcome Dinner", "Vendor Acme Catering delivers at 1600"),
        (T(21, 30), 1, "The Forum", "Evening Entertainment: Piano Night", None)])
    day("Day 2", [("DAY:", "SUNDAY"), ("DATE:", "7 MAR"), ("PORT:", "Strasbourg"), ("ARRIVE:", "0800"), ("DEPART:", "1400")], [
        (T(6, 0), T(8, 0), "Aft Lounge", "Early Riser Breakfast", None),
        (T(7, 0), T(7, 30), "Sun Deck", "Wellness Activity: Morning Stretch", None),
        (T(9, 0), T(12, 30), "Ashore", "Strasbourg Old Town Walk", "Meet at the gangway at 8:45 AM"),
        (T(10, 0), T(11, 0), "The Forum", "Sound check and set up for the evening show", None),
        ("0930", 1130, "Coffee Bar", "Continental Breakfast", None),
        (T(17, 0), T(6, 30), "Main Lounge", "Cocktail Hour", None),
        ("after dinner", None, "The Forum", "Movie Night", None),
        (T(20, 30), "late", "The Forum", "Evening Show", None)])
    day("Day 3 (Debark)", [("DAY:", "MONDAY"), ("DATE:", "8 MAR"), ("PORT:", "Cologne"), ("ARRIVE:", "0700")], [
        (T(6, 30), T(8, 30), "The Restaurant", "Farewell Breakfast", None),
        (T(9, 0), None, "Gangway", "Disembarkation", "Luggage outside your stateroom by 7:00 AM")])
    wb.save(path); return path
# the stand-in for the AI: it answers the way the real one is asked to
def fake_ai(route, calls, mode):
    b = route.request.post_data_json; calls.append(b)
    if mode == "down": return route.fulfill(status=502, content_type="application/json", body=json.dumps({"error": "The AI did not answer this time."}))
    rows = []
    for r in b["rows"]:
        t = r[3].lower(); out = any(w in t for w in ("meeting", "sound check", "set up")); cat = "dining" if any(w in t for w in ("lunch", "dinner", "breakfast", "cocktail")) else "ashore" if "walk" in t else "show" if any(w in t for w in ("show", "entertainment", "movie")) else "wellness" if "wellness" in t else "ship"
        note = "Meet at the gangway at 8:45 AM" if "walk" in t else "Bring your life jacket." if "drill" in t else ""
        rows.append({"keep": not out, "cat": cat, "venue": "The Parlor" if r[2] == "Parlor" else "", "note": note})
    route.fulfill(status=200, content_type="application/json", body=json.dumps({"rows": rows, "country": {"Basel (Rhine)": "Switzerland", "Strasbourg": "France", "Cologne": "Germany"}.get(b["port"], ""), "check": ["Cocktail Hour ends at 6:30 AM, which is before it starts."] if any("Cocktail" in r[3] for r in b["rows"]) else [], "via": "own"}))

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    c = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); pg = c.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "502" not in m.text else None)
    bodies = []; pg.on("request", lambda r: bodies.append(r.post_data or "") if r.method != "GET" else None)
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    calls = []; mode = {"m": "ok"}
    c.route("**/api/workspace**", lambda r: (lambda resp: r.fulfill(status=resp.status, content_type="application/json", body=json.dumps({**resp.json(), "ai": True})))(r.fetch()))      # this site has an AI
    c.route("**/api/eo", lambda r: fake_ai(r, calls, mode["m"]))
    api = lambda path: pg.request.get(B + "/api/" + path).json()
    low = lambda sel: pg.inner_text(sel).strip().lower()
    two = lambda sel: (pg.click(sel), pg.wait_for_timeout(250), pg.click(sel), pg.wait_for_timeout(900))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1000)
    seen = lambda: {k: v for k, v in api("program").items() if k != "opens"}       # what guests get. "opens" only says when to ask again
    before = seen()

    # ---------- a new cruise, built from its Event Order ----------
    pg.click("#cwNav [data-s=settings]"); pg.wait_for_timeout(600); two("[data-c=addcruise]")
    NEW = pg.evaluate("sessionStorage.getItem('tc-cruise')")
    ok("the Cruises page offers the Event Order for the open cruise", pg.locator("[data-c=eopick]").count() == 1 and "event order" in low("#cwMain"))
    f = event_order(os.path.join(TMP, "Event Order Spring Charter.xlsx"))
    pg.set_input_files("#eoFile", f); until(pg, "!!document.querySelector('#dlg[open] [data-c=eogo]')"); sheet = pg.inner_text("#dlg")
    ok("the file is read: three days, and the dates from the Itinerary tab", "3 days and 17 rows" in sheet and "Mar 6, 2027 to Mar 8, 2027" in sheet, sheet[:400])
    ok("it says which tabs are read", "Itinerary, Day 1 (Embark), Day 2, Day 3 (Debark)" in sheet, sheet)
    ok("and which are never opened: every tab with people on it, and the hidden one", all(t in sheet for t in ("Profiles", "Manifest", "Rooming List", "Day 9")) and "Never opened".upper() in sheet.upper(), sheet)
    ok("it says what goes to the AI and what stays on the computer", "the file stays on your computer" in sheet.lower() and "copied from the file as they are" in sheet.lower())
    ok("nothing has been sent or changed yet", not calls and pg.input_value("#sfStart") == "")
    pg.wait_for_timeout(700); pg.screenshot(path=SHOTS + "eo_question.png")
    pg.click("[data-c=eogo]"); until(pg, "/in your draft/i.test((document.querySelector('#dlg h2') || {}).textContent || '')", 15000); pg.wait_for_timeout(900); res = pg.inner_text("#dlg"); pg.screenshot(path=SHOTS + "eo_result.png")
    pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(2200)
    w = api("workspace?cruise=" + NEW); dr = (w["draft"] or {}).get("draft") or {}; days = dr.get("days", [])
    ev = lambda i: [(e["t"], e["e"], e["title"], e["venue"], e["cat"], e["note"]) for e in days[i]["events"]]
    ok("the draft of this cruise holds the program, saved on the server", len(days) == 3 and dr.get("start") == "2027-03-06", [len(days), dr.get("start")])
    ok("ports, countries and times are the ones in the Itinerary tab", [(x["port"], x["country"], x["arrive"], x["depart"]) for x in days] == [("Basel (Rhine)", "Switzerland", "", "18:00"), ("Strasbourg", "France", "08:00", "13:00"), ("Cologne", "Germany", "07:00", "")], [(x["port"], x["country"], x["arrive"], x["depart"]) for x in days])
    ok("day 1: every guest event with its exact times, the venue under the ship's own name", ev(0) == [("12:00", "14:00", "Lunch", "The Restaurant", "dining", ""), ("15:00", "", "General Boarding Begins", "Gangway", "ship", ""), ("17:15", "17:45", "Safety Drill", "Main Lounge", "ship", "Bring your life jacket."), ("19:00", "21:00", "Welcome Dinner", "The Restaurant", "dining", ""), ("21:30", "00:00", "Evening Entertainment: Piano Night", "The Forum", "show", "")], ev(0))
    ok("day 2: times typed as 0930 and 1130 are read, a time that is not one is not made up", ("09:30", "11:30", "Continental Breakfast", "Coffee Bar", "dining", "") in ev(1) and ("20:30", "", "Evening Show", "The Forum", "show", "") in ev(1) and not any(e[2] == "Movie Night" for e in ev(1)), ev(1))
    ok("day 2: a wrong looking time is copied as it stands, not corrected", ("17:00", "06:30", "Cocktail Hour", "Main Lounge", "dining", "") in ev(1), ev(1))
    ok("what is only for the team is not in the program", not any(e[2] in ("Transcend team meeting", "Sound check and set up for the evening show") for i in range(3) for e in ev(i)))
    R = res.lower()
    ok("the result says how much was built and how much was left out", "3 days and 13 events" in R and "2 rows were left out as not for guests" in R, res[:300])
    ok("left out rows are listed by day, time and title, so nothing disappears unseen", "day 1, 1:00 pm: transcend team meeting" in R and "day 2, 10:00 am: sound check and set up for the evening show" in R, res)
    ok("two ports on one date in the Itinerary tab: said, and which one the program shows", "day 2: the itinerary tab lists strasbourg and speyer for mar 7, 2027. the program shows strasbourg." in R, res)
    ok("a time that differs between the Itinerary tab and the Day tab: said, and which one is used", "day 2: departure is 1:00 pm in the itinerary tab and 2:00 pm in the day 2 tab. the program follows the itinerary tab." in R, res)
    ok("a row without a start time: said, with what was written", "day 1: no start time, so not taken over: luggage delivery to staterooms" in R and 'day 2: no start time, so not taken over: movie night (written as "after dinner")' in R, res)
    ok("an end time that could not be read: said", 'day 2, evening show: the end time is written as "late" and could not be read. it was left empty.' in R, res)
    ok("an end before its start: said by the workspace itself and by the AI", "day 2, cocktail hour: it ends at 6:30 am, before it starts at 5:00 pm. it was copied as it stands in the file." in R and "day 2: cocktail hour ends at 6:30 am, which is before it starts." in R, res)
    ok("notes guests will read are listed for a last look", "notes guests will read (2)" in R and "day 1, safety drill: bring your life jacket." in R and "day 2, strasbourg old town walk: meet at the gangway at 8:45 am" in R, res)
    sent = json.dumps(calls)
    ok("the AI was asked once per day, and told once that a new file starts", len(calls) == 3 and [bool(x.get("first")) for x in calls] == [True, False, False] and calls[0]["file"] == "Event Order Spring Charter.xlsx", [x.get("first") for x in calls])
    ok("it got the rows of the Day tabs: times, venue, title, notes", calls[0]["rows"][0] == ["12:00", "14:00", "The Restaurant", "Lunch", ""] and calls[1]["port"] == "Strasbourg" and "The Parlor" in calls[0]["venues"], calls[0]["rows"][:2])
    everything = " ".join(bodies)
    ok("no request of the whole session carries a name or a stateroom from the tabs with people on them", SECRET[0] not in everything and SECRET[1] not in everything and "Vegetarian" not in everything and "Hidden day" not in everything)
    ok("the file itself was not uploaded", not any(len(b) > 60000 for b in bodies) and "PK\x03\x04" not in everything)
    ok("guests see nothing of it", seen() == before and next(x for x in w["cruises"] if x["sid"] == NEW)["kind"] == "draft")
    ok("the page moved to the program, on day one", "Basel" in pg.inner_text("#cwMain") and pg.locator(".cw-days [data-c=dsel]").count() == 3, pg.inner_text("#cwMain")[:200])
    pg.click("#cwNav [data-s=settings]"); pg.wait_for_timeout(600)
    ok("the first day of the cruise came from the Itinerary tab, the swap times stayed at noon", pg.input_value("#sfStart") == "2027-03-06" and pg.input_value("#sfFrom") == "12:00" and pg.input_value("#sfUntil") == "12:00")
    pg.click("[data-c=eolast]"); until(pg, "!!document.querySelector('#dlg[open]')"); ok("the result of the last import can be shown again", "left out, not for guests (2)" in low("#dlg")); pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(500)
    # it can be published like any program: name it, publish
    pg.fill("#sfTitle", "Spring Charter"); pg.wait_for_timeout(1800); pg.click("#cwPublish"); until(pg, "!!document.querySelector('[data-c=publishgo]')"); sh = low("#dlg")
    ok("publish: the review lists it as a new cruise and warns about the end before the start", "new cruise: 3 days, 13 events" in sh and "ends before it starts" in sh, sh[:600])
    pg.click("[data-c=publishgo]"); until(pg, "/Published/.test(document.getElementById('cwToast').textContent)")
    ok("published: it waits for its day, guests still see the running cruise", seen() == before and next(x for x in api("workspace")["cruises"] if x["sid"] == NEW)["state"] == "coming")

    # ---------- the AI does not answer: the import still works, and says what that means ----------
    pg.wait_for_timeout(900)
    w0 = api("workspace?cruise=" + NEW); mine = w0["program"]; mine["days"][1].update({"city": {"port": "Strasbourg", "lead": "A city of canals and timber houses.", "know": ["Seat of the European Parliament."], "see": [["Cathedral", "A Gothic landmark."]], "photos": []}, "img": "strasbourg", "note": "Enjoy the old town today.", "by": "Your cruise director"})
    r = pg.request.put(B + "/api/draft", headers=H, data=json.dumps({"sid": NEW, "draft": mine, "ver": w0["draft"]["ver"]})); pg.reload(); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1200); pg.click("#cwNav [data-s=settings]"); pg.wait_for_timeout(600)
    mode["m"] = "down"; calls.clear(); pg.set_input_files("#eoFile", f); until(pg, "!!document.querySelector('#dlg[open] [data-c=eogo]')")
    ok("choosing a file again: it says that the days in the draft are replaced, and what stays", "it replaces the days in the draft of this cruise. city pages, photos and day notes stay with their ports" in low("#dlg"))
    pg.click("[data-c=eogo]"); until(pg, "/in your draft/i.test((document.querySelector('#dlg h2') || {}).textContent || '')", 20000); R = low("#dlg"); pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(2200)
    days = api("workspace?cruise=" + NEW)["draft"]["draft"]["days"]
    ok("the AI is down: every row with a start time is taken over, nothing is left out", sum(len(x["events"]) for x in days) == 15 and any(e["title"] == "Transcend team meeting" for e in days[0]["events"]) and "left out, not for guests" not in R, [sum(len(x["events"]) for x in days), R[:200]])
    ok("and the result says so for every day", R.count("the ai did not answer for this day. every row was taken over") == 3, R)
    ok("each kind is still read from plain words in the title", [e["cat"] for e in days[0]["events"]][:2] == ["dining", "ship"] and next(e for e in days[1]["events"] if "Wellness" in e["title"])["cat"] == "wellness")
    ok("each day was tried twice before giving up", len(calls) == 6, len(calls))
    ok("the city page, the photo and the day note the team made for a port stay with that port", r.status == 200 and (days[1].get("city") or {}).get("lead") == "A city of canals and timber houses." and days[1].get("img") == "strasbourg" and days[1].get("note") == "Enjoy the old town today." and not days[0].get("city"), [r.status, days[1].get("city"), days[1].get("img"), days[1].get("note")])
    looks = [l for l in R.split("\n") if l.startswith("day ")]
    ok("the list reads in the order of the days", looks == sorted(looks, key=lambda l: int(l.split()[1].rstrip(":,"))) and len(looks) >= 6, looks)
    ok("guests still see the version that was published, not this draft", api("workspace?cruise=" + NEW)["ver"] > 0 and seen() == before)
    two("#cwDiscard")

    # ---------- files that are not an Event Order ----------
    mode["m"] = "ok"; bad = os.path.join(TMP, "notes.xlsx"); open(bad, "w").write("this is not a spreadsheet")
    pg.click("#cwNav [data-s=settings]"); pg.wait_for_timeout(500); pg.set_input_files("#eoFile", bad); pg.wait_for_timeout(900)
    ok("a file that is not Excel: said plainly, nothing changes", "could not be opened" in low("#cwToast") and pg.locator("#dlg[open]").count() == 0, low("#cwToast"))
    old = os.path.join(TMP, "old.xls"); open(old, "wb").write(b"\xd0\xcf\x11\xe0old"); pg.set_input_files("#eoFile", old); pg.wait_for_timeout(900)
    ok("an old .xls file: it says to save it as .xlsx", "save it as .xlsx" in low("#cwToast"), low("#cwToast"))
    f2 = event_order(os.path.join(TMP, "no-agenda.xlsx"), agenda_head=("WHEN", "UNTIL", "ROOM", "WHAT", "REMARKS"), with_itinerary=False)
    calls.clear(); pg.set_input_files("#eoFile", f2); until(pg, "!!document.querySelector('#dlg[open] [data-c=eogo]')"); pg.click("[data-c=eogo]"); until(pg, "/in your draft/i.test((document.querySelector('#dlg h2') || {}).textContent || '')", 15000); R = low("#dlg")
    ok("no Itinerary tab: said, the ports come from the Day tabs", "no itinerary tab with dates and ports was found" in R, R[:300])
    ok("a Day tab without the agenda table: said for each day, nothing is guessed, the AI is not asked", R.count("the agenda was not found") == 3 and not calls, [R, len(calls)])
    pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(800); two("#cwDiscard")
    ok("no errors on the page", not errs, errs[:3])
    c.close()

    # ---------- a site without the AI: the import works on its own ----------
    c = br.new_context(viewport={"width": 390, "height": 844}, service_workers="block", has_touch=True, is_mobile=True); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    asked = []; pg.on("request", lambda r: asked.append(r.url) if "/api/eo" in r.url else None)
    pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW})); pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1000)
    pg.select_option("#cwCruise [data-c2=cruise]", NEW); pg.wait_for_timeout(1200); pg.click("#cwNav [data-s=settings]"); pg.wait_for_timeout(600)
    pg.set_input_files("#eoFile", f); until(pg, "!!document.querySelector('#dlg[open] [data-c=eogo]')")
    ok("no AI on this site: the question says that every row is taken over", "the ai is not switched on for this site, so every row is taken over" in pg.inner_text("#dlg").lower())
    ok("on a phone the question fits the screen", pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0)
    pg.click("[data-c=eogo]"); until(pg, "/in your draft/i.test((document.querySelector('#dlg h2') || {}).textContent || '')", 15000); R = pg.inner_text("#dlg").lower()
    ok("no AI on this site: the program is built without asking anyone", "3 days and 15 events" in R and not asked, [R[:200], asked])
    pg.screenshot(path=SHOTS + "eo_phone.png"); c.close()
    ok("no errors at the end", not errs, errs[:3])
    br.close()
print("ALL PASSED" if ok_all else "SOME FAILED"); sys.exit(0 if ok_all else 1)
