"""The guest list and the guest sign in. The team chooses the manifest (Excel read in the browser, PDF and photo by a stand-in
AI), checks it and saves it. From then on the cruise opens for a guest who types any part of the name and the stateroom number.
The phone stays signed in. The app knows which cruise a guest belongs to: running, coming, or just over, where the review button
shows only if this guest has not left a review, on any phone. Every name in here is made up."""
import os, sys, json, tempfile, urllib.request
import openpyxl
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get("TC_AXE") or ""; TMP = tempfile.mkdtemp()
B = "http://localhost:8765"; ok_all = True; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; K = "tc-daily-program-v6"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:500]) if (extra != "" and not cond) else ""))
clock = lambda at: urllib.request.urlopen(B + "/__clock?at=" + at).read()
WIDE = "document.documentElement.scrollWidth - document.documentElement.clientWidth"
def prog(sid, start, ports, name): return {"sid": sid, "title": name, "start": start, "from": "12:00", "until": "12:00", "guests": 5, "days": [{"port": p, "country": "Germany", "img": "", "arrive": "08:00", "aboard": "", "depart": "18:00", "note": "", "events": [{"id": f"{sid}{i}", "t": "12:00", "e": "", "title": f"Lunch in {p}", "venue": "The Restaurant", "cat": "dining", "note": ""}]} for i, p in enumerate(ports)]}
ONE = prog("cruise-one", "2027-01-10", ["Cologne", "Bonn", "Cochem", "Basel", "Strasbourg", "Bamberg", "Wertheim"], "First"); TWO = prog("cruise-two", "2027-01-16", ["Frankfurt", "Bonn", "Cologne", "Cochem", "Basel", "Amsterdam", "Amsterdam"], "Second")
# an Excel the way the event orders look: a title line, the heading below it, two guests on one line, private columns beside them
XL = os.path.join(TMP, "manifest one.xlsx"); wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Itinerary"; ws.append(["DATE", "PORT"]); ws = wb.create_sheet("MANIFEST")
for r in [["", "", "", "", "Charterer| Contact Name"], ["Stateroom #", "Bed Type Available", "Company", "First Name", "Last Name", "Email", "First Name", "Last Name", "Email", "Passport"], ["301s", "King", "Example Co", "Margaret", "O'Brien", "m@example.com", "", "", "", "X1234567"], ["204", "Twin", "", "John", "Smith", "", "Mary", "Smith", "", "Y7654321"], ["205-207", "", "", "Jürgen", "Müller", "", "Anna", "Müller", "", ""], ["", "", "", "Late", "Arrival", "", "", "", "", ""]]: ws.append(r)
wb.save(XL)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    clock("2027-01-08T10:00:00Z"); tm = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); ap = tm.new_page(); ap.on("pageerror", lambda e: errs.append("team: " + str(e)))
    if ap.request.get(B + "/api/setup").json().get("needed"): ap.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: ap.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    for x in (ONE, TWO): r = ap.request.put(B + "/api/program", headers=H, data=json.dumps({"program": x, "base": 0, "summary": "t"})); ok("published " + x["sid"], r.ok, r.text()[:200])
    get = lambda q="": json.load(urllib.request.urlopen(B + "/api/program" + q))

    # ---------- the team: choose, check, save ----------
    ai = []
    tm.route("**/api/workspace**", lambda r: (lambda a: r.fulfill(status=a.status, content_type="application/json", body=json.dumps({**a.json(), "ai": True})))(r.fetch()))
    tm.route("**/api/guests/read", lambda r: (ai.append(json.loads(r.request.post_data)), r.fulfill(status=200, content_type="application/json", body=json.dumps({"list": [{"name": "Paula Berg", "room": "110"}, {"name": "Made Up", "room": "111"}, {"name": "Peter Berg", "room": "110"}], "say": ""})))[1])
    ap.goto(B + "/#crew"); ap.wait_for_selector("body.crewmode", timeout=9000); ap.wait_for_timeout(1200); ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(600)
    def cruise(sid):
        if ap.locator("#cwNav [data-s=settings][aria-current]").count() == 0: ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(700)
        if ap.locator(f"[data-c=opencruise][data-sid={sid}]").count(): ap.click(f"[data-c=opencruise][data-sid={sid}]"); ap.wait_for_timeout(1300)
        if ap.locator("#cwNav [data-s=settings][aria-current]").count() == 0: ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(700)
        ap.click("#cwNav [data-s=guests]"); ap.wait_for_timeout(1300)      # the guest list has its own page
    cruise("cruise-one"); t = ap.inner_text("#cwMain"); ok("no list yet: the Guests page says the cruise opens for everyone", "No guest list for" in t and "opens for everyone" in t, t[:300])
    ap.set_input_files("#glFile", XL); ap.wait_for_timeout(2500); t = ap.inner_text("#cwMain"); L = ap.evaluate("[...document.querySelectorAll('.mx.gl tbody tr')].map(r => [...r.querySelectorAll('input')].map(i => i.value).join('|'))")
    ok("Excel: every guest with the stateroom, two on one line, nobody sent to the AI", sorted(L) == sorted(["Late Arrival|", "John Smith|204", "Mary Smith|204", "Jürgen Müller|205-207", "Anna Müller|205-207", "Margaret O'Brien|301s"]) and ai == [], L)
    ok("a guest without a stateroom stands first and is marked", L[0] == "Late Arrival|" and ap.locator(".mx.gl tr.bad").count() == 1 and "1 without a stateroom stands first" in t, t[-900:]); ok("the number of guests is compared with the cruise", "say 5 guests, the file has 6" in t)
    ok("nothing is saved by choosing a file", ap.request.get(B + "/api/guests?sid=cruise-one").json()["list"] is None); ap.locator("#glTop").scroll_into_view_if_needed(); ap.screenshot(path=SHOTS + "gl_check.png")
    ap.fill('[data-gl=room][data-i="0"]', "112"); ap.click("[data-c=glsave]"); ap.wait_for_timeout(400); ok("one click does not save", ap.request.get(B + "/api/guests?sid=cruise-one").json()["list"] is None); ap.click("[data-c=glsave]"); ap.wait_for_timeout(2500)
    m = ap.request.get(B + "/api/guests?sid=cruise-one").json(); ok("saved: six guests, only name and stateroom", len(m["list"]) == 6 and all(set(g) <= {"id", "name", "room", "alt"} for g in m["list"]) and "X1234567" not in json.dumps(m), m); ok("the Guests page shows the six guests", "6 guests in" in ap.inner_text("#cwMain") and ap.locator(".gp-t tbody tr").count() == 6, ap.inner_text("#cwMain")[:300]); ap.screenshot(path=SHOTS + "gl_saved.png")
    cruise("cruise-two"); TX = os.path.join(TMP, "list.csv"); open(TX, "w").write("Some list\nPaula Berg is in 110 with Peter Berg paula@example.com passport C01234567\n"); ap.set_input_files("#glFile", TX); ap.wait_for_timeout(2500); t = ap.inner_text("#cwMain")
    ok("a file without a table goes to the AI, without email and passport number", len(ai) == 1 and "Paula" in ai[0]["text"] and "example.com" not in ai[0]["text"] and "01234567" not in ai[0]["text"], ai)
    ok("a name the file does not have is pointed out", "Made Up: this name is not in the file" in t and "Read by the AI" in t, t[-800:]); ap.locator(".mx.gl tr", has=ap.locator('input[value="Made Up"]')).locator("[data-c=glrm]").click(); ap.wait_for_timeout(300); ap.click("[data-c=glsave]"); ap.wait_for_timeout(300); ap.click("[data-c=glsave]"); ap.wait_for_timeout(2500)
    ok("the second cruise has its own list", [g["name"] for g in ap.request.get(B + "/api/guests?sid=cruise-two").json()["list"]] == ["Paula Berg", "Peter Berg"])
    an = br.new_context().request; ok("nobody outside the team can read a list", an.get(B + "/api/guests?sid=cruise-one", headers=H).status == 401 and an.put(B + "/api/guests?sid=cruise-one", headers=H, data="{}").status == 401)

    # ---------- the guests ----------
    def phone(at, ctx=None, url="/", w=390, h=844):
        clock(at); c = ctx or br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, service_workers="block", has_touch=True, is_mobile=True, timezone_id="Europe/Berlin"); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.posts = []; pg.on("request", lambda r: pg.posts.append(json.loads(r.post_data)) if r.url.endswith("/api/feedback") and r.method == "POST" else None)
        pg.clock.install(time=at); pg.goto(B + url); pg.wait_for_timeout(1700); return c, pg
    T = lambda pg: pg.inner_text("#app").replace("\n", " ")
    def sign(pg, n, r): pg.fill("#siName", n); pg.fill("#siRoom", r); pg.tap("#siGo"); pg.wait_for_timeout(1500)
    D2, LASTDAYS, OVER = "2027-01-11T10:00:00Z", "2027-01-14T10:00:00Z", "2027-01-16T12:30:00Z"
    g = None; clock(D2); g = get(); ok("the server gives no program without a sign in", g["program"] is None and g.get("signin") == 1 and "Bonn" not in json.dumps(g), g); ok("...and not with a made-up word", get("?k=abc")["program"] is None and get("?c=cruise-one&k=" + "0" * 24)["program"] is None)
    c, pg = phone(D2); ok("the app asks for the name and the stateroom number", "Welcome on board" in T(pg) and pg.locator("#siName").count() == 1 and "Bonn" not in T(pg), T(pg)); pg.screenshot(path=SHOTS + "sign.png")
    if AXE: pg.add_script_tag(path=AXE); res = pg.evaluate("axe.run(document.querySelector('#app'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id))"); ok("accessibility", res == [], res)
    pg.tap("#siGo"); pg.wait_for_timeout(300); ok("empty: it says what is missing", "type your stateroom number" in T(pg)); pg.fill("#siName", "Obrien"); pg.clock.fast_forward(95000); pg.wait_for_timeout(900); ok("while the guest types, nothing is wiped", pg.input_value("#siName") == "Obrien")
    sign(pg, "Johnson", "301"); ok("a wrong name: a kind word", "does not match our guest list" in T(pg)); sign(pg, "Brien x", "999"); sign(pg, "Nobody", "301"); ok("three wrong tries: ask at reception, and try again", "ask at reception" in T(pg) and pg.locator("#siGo").is_enabled(), T(pg)); pg.screenshot(path=SHOTS + "sign_wrong.png")
    sign(pg, "margret obrian", "301"); ok("a part of the name with typing mistakes opens the program", "Today in Bonn" in T(pg) and "Lunch in Bonn" in T(pg), T(pg)); pg.close()
    c, pg = phone("2027-01-12T10:00:00Z", c); ok("the next day: still signed in", "Today in Cochem" in T(pg)); pg.close()
    pg = c.new_page(); pg.route("**/api/program*", lambda r: r.abort()); pg.clock.install(time="2027-01-12T15:00:00Z"); pg.goto(B + "/"); pg.wait_for_timeout(1700); ok("no connection: the program is still there", "Today in Cochem" in T(pg)); c1 = c; pg.close()
    c, pg = phone(D2); sign(pg, "smith", "204"); ok("two guests with the same name in one stateroom: the app asks who", pg.locator(".pickme button").all_inner_texts() == ["JOHN SMITH", "MARY SMITH"], pg.locator(".pickme button").all_inner_texts()); pg.screenshot(path=SHOTS + "sign_who.png"); pg.locator(".pickme button", has_text="Mary").tap(); pg.wait_for_timeout(1500); ok("...and opens", "Today in Bonn" in T(pg)); c2 = c; pg.close()

    # mid cruise and survey: only that it was done is kept
    kp = lambda sid="cruise-one": ap.request.get(B + "/api/guests?sid=" + sid).json()
    id_ = {x["name"]: x["id"] for x in kp()["list"]}; ok("signed in: two so far", kp()["part"] == {"guests": 6, "in": 2, "mid": 0, "end": 0}, kp()["part"])
    def answer(pg, named, stars=4):
        pg.evaluate("goTab('feedback', true)"); pg.wait_for_timeout(900); pg.evaluate(f"sv.a[WHOLE] = {stars}; sv.a['Cleanliness'] = 2; sv.step = 9; svSave(); svGo(9)"); pg.wait_for_timeout(500); pg.tap(f"[data-act=swho][data-v='{named}']"); pg.wait_for_timeout(300)
    c, pg = phone(LASTDAYS, c2); answer(pg, 1); ok("with a name: the app knows it, nothing to type", pg.locator("#svName").count() == 0 and "Mary Smith, stateroom 204" in T(pg), T(pg)); pg.screenshot(path=SHOTS + "sign_survey.png"); pg.tap("[data-act=sendsv]"); pg.wait_for_timeout(1200); ok("sent", "Thank you" in T(pg)); pg.close()
    rows = lambda sid="cruise-one": ap.request.get(B + "/api/feedback?sid=" + sid).json()["feedback"]
    ok("the review carries the name from the guest list", {(f["guest"], f["room"]) for f in rows()} == {("Mary Smith", "204")}, rows()); ok("the list shows that Mary is done", kp()["done"][id_["Mary Smith"]] == {"in": True, "end": True}, kp()["done"])
    c, pg = phone(LASTDAYS); sign(pg, "mary", "204"); ok("Mary on another phone: no second review", "Today in Strasbourg" in T(pg) and not pg.evaluate("surveyOpen()"), T(pg)); c.close()

    # ---------- the cruise is over, the next one is running ----------
    c, pg = phone(OVER, c1); ok("the phone of a guest who has not left a review: thank you, and the button", "Thank you for sailing with us" in T(pg) and "Leave a review" in T(pg).replace("LEAVE A REVIEW", "Leave a review") and "Frankfurt" not in T(pg), T(pg)); pg.screenshot(path=SHOTS + "sign_over.png"); pg.close()
    c, pg = phone(OVER); ok("the general address after the swap: sign in", pg.locator("#siName").count() == 1); sign(pg, "john smith", "204"); ok("a guest of the old cruise signs in on the new cruise's day: the app knows, thank you and the button", "Thank you for sailing with us" in T(pg) and pg.locator("[data-act=latefb]").count() == 1 and "Frankfurt" not in T(pg), T(pg))
    pg.tap("[data-act=latefb]"); pg.wait_for_timeout(800); pg.evaluate("sv.a[WHOLE] = 5; sv.step = 9; svSave(); svGo(9)"); pg.wait_for_timeout(400); pg.tap("[data-act=swho][data-v='0']"); pg.tap("[data-act=sendsv]"); pg.wait_for_timeout(1500); f = pg.posts[-1] if pg.posts else {}
    ok("the late review goes to the old cruise, without a name", f.get("sid") == "cruise-one" and f.get("name") == "" and [x for x in rows() if x["rating"] == 5 and x["guest"] == ""] != [] and rows("cruise-two") == [], f); ok("the button is gone", pg.locator("[data-act=latefb]").count() == 0); c.close()
    c, pg = phone(OVER); sign(pg, "John", "204"); ok("John again on another phone: thank you, no button", "Thank you for sailing with us" in T(pg) and pg.locator("[data-act=latefb]").count() == 0, T(pg))
    pg.tap("[data-act=signnew]"); pg.wait_for_timeout(700); sign(pg, "paula", "110"); ok("sign in for another cruise from that page: the new cruise", "Today in Frankfurt" in T(pg), T(pg)); c.close()
    c, pg = phone("2027-01-19T13:00:00Z"); sign(pg, "Anna", "205"); ok("three days after the cruise: thank you, and no button any more", "Thank you for sailing with us" in T(pg) and pg.locator("[data-act=latefb]").count() == 0, T(pg)); c.close()
    c, pg = phone("2027-01-13T10:00:00Z", url="/?c=cruise-two"); ok("the link of a coming cruise needs no sign in to say when it starts", "Your cruise starts in 3 days" in T(pg), T(pg)); pg.close(); c, pg = phone("2027-01-17T10:00:00Z", c); ok("...from its start it asks", pg.locator("#siName").count() == 1, T(pg)); sign(pg, "berg peter", "110"); ok("...and opens", "Today in Bonn" in T(pg)); c.close()
    for w in (320, 412): c, pg = phone("2027-01-17T10:00:00Z", w=w, h=700); ok(f"{w} px: the sign in fits", pg.evaluate(WIDE) <= 0); c.close()
    c = br.new_context(viewport={"width": 1366, "height": 860}, service_workers="block"); pg = c.new_page(); pg.clock.install(time="2027-01-17T10:00:00Z"); pg.goto(B + "/"); pg.wait_for_timeout(1500); pg.screenshot(path=SHOTS + "sign_laptop.png"); pg.locator(".foot .crewin:visible").first.click(); pg.wait_for_timeout(700); ok("a laptop: the team still finds its door, through Crew", pg.locator("#dlg [data-act=crew]").is_visible()); c.close()

    # ---------- the KPI page, the guest list, a correction, and the end ----------
    ok("a forged pass counts for nobody", an.post(B + "/api/feedback", headers=H, data=json.dumps({"kind": "pulse", "rating": 5, "sid": "cruise-one", "day": 4, "cid": "forged-000001", "pass": id_["Anna Müller"] + "." + "0" * 32, "ts": 1799750000000})).status == 201 and "mid" not in kp()["done"].get(id_["Anna Müller"], {}))
    r = ap.request.put(B + "/api/guests?sid=cruise-one", headers=H, data=json.dumps({"list": [{"name": x["name"], "room": "303" if x["name"] == "Mary Smith" else x["room"]} for x in kp()["list"]]})); ok("a room change keeps the guest signed in and done", r.ok and {x["name"]: x["id"] for x in kp()["list"]} == id_ and kp()["done"][id_["Mary Smith"]].get("end"), kp())
    clock("2027-01-16T13:00:00Z"); ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(500); cruise("cruise-one"); ap.click("#cwNav [data-s=feedback]"); ap.wait_for_timeout(1500); ap.reload(); ap.wait_for_selector("body.crewmode"); ap.wait_for_timeout(1500); ap.click("#cwNav [data-s=feedback]"); ap.wait_for_timeout(1500); t = ap.inner_text("#cwMain").replace("\n", " ")
    ok("KPI: who took part", "Who took part" in t and "SIGNED IN 4" in t.upper() and "SURVEY DONE 2" in t.upper(), t[:1500]); ap.locator(".rp-part").scroll_into_view_if_needed(); ap.screenshot(path=SHOTS + "kpi_part.png"); ap.click("[data-c=glshow]"); ap.wait_for_timeout(1500); ok("the Guests page: who answered, not what", "Mary Smith" in ap.inner_text("#cwMain") and "Not yet" in ap.inner_text("#cwMain") and ap.locator("#cwNav [data-s=guests][aria-current]").count() == 1, ap.inner_text("#cwMain")[:400]); ap.screenshot(path=SHOTS + "gl_who.png")
    r = ap.request.post(B + "/api/reports", headers=H, data=json.dumps({"sid": "cruise-one", "kind": "feedback"})); ok("the official report is made", r.ok, r.text()[:200]); open(SHOTS + "gl_report.pdf", "wb").write(ap.request.get(B + "/api/reports/" + r.json()["report"]["id"] + "/file", headers=H).body())
    clock("2027-02-14T10:00:00Z"); ap.request.get(B + "/api/workspace", headers=H); ok("29 days after the cruise the list is still there", kp()["list"] is not None); clock("2027-02-15T13:00:00Z"); ap.request.get(B + "/api/workspace", headers=H); z = kp(); ok("30 days after the cruise the names are deleted, the numbers stay", z["list"] is None and z["part"] == {"guests": 6, "in": 4, "mid": 0, "end": 2}, z); ok("the other cruise keeps its list", kp("cruise-two")["list"] is not None)
    ok("no script errors", errs == [], errs); br.close()
print("ALL PASS" if ok_all else "FAILED"); sys.exit(0 if ok_all else 1)
