"""Feedback the guest can reach: the speech bubble at the top (quick feedback, any day) and the survey of the last days.
The menu has no Feedback button. From two days before the last day one button above the program opens the survey: six areas,
the cruise overall, would you recommend us, one comment, with a name or anonymous. One survey per phone. The answers land on
the KPI page as one guest, a low one is one follow up, and a name shows only if the guest chose so."""
import os, sys, json, tempfile, urllib.request
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get("TC_AXE") or ""
B = "http://localhost:8765"; ok_all = True; MAGIC = "2026-12-05-magic"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
MID, END = "2026-12-07T13:00:00Z", "2026-12-10T10:00:00Z"
EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
clock = lambda at: urllib.request.urlopen(B + "/__clock?at=" + at).read()
WIDE = "document.documentElement.scrollWidth - document.documentElement.clientWidth"
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w=390, h=844, at=MID, mobile=True, before=None):
        clock(at); c = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if mobile else 1, service_workers="block", has_touch=mobile, is_mobile=mobile, timezone_id="Europe/Berlin"); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.posts = []
        pg.on("request", lambda r: pg.posts.append(json.loads(r.post_data)) if r.url.endswith("/api/feedback") and r.method == "POST" else None)
        if before: c.add_init_script(before)
        pg.clock.install(time=at); pg.goto(B + "/"); pg.wait_for_timeout(1500); pg.clock.fast_forward(1000); pg.wait_for_timeout(300); return c, pg
    def axe(pg, sel, name):
        if AXE:
            pg.add_script_tag(path=AXE); res = pg.evaluate("s => axe.run(document.querySelector(s), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.target).join(' ')))", sel); ok(name + ": passes the accessibility check", res == [], res)

    # ---------- quick feedback, in the middle of the cruise ----------
    for w in (360, 390, 412):
        c, pg = page(w=w)
        ok(f"{w}: the menu is Program, Itinerary, Health", pg.evaluate("[...document.querySelectorAll('#tabs .tab')].map(b => b.textContent)") == ["Program", "Itinerary", "Health"])
        b = pg.locator("#askBtn").bounding_box(); ok(f"{w}: the speech bubble is on the screen and large enough to tap", b and b["width"] >= 44 and b["height"] >= 44 and b["x"] + b["width"] <= w, b)
        ok(f"{w}: before the last days the feedback sheet has no survey button", not pg.evaluate("surveyOpen()")); ok(f"{w}: nothing runs off the screen", pg.evaluate(WIDE) <= 0)
        pg.screenshot(path=SHOTS + f"sv_program_{w}.png")
        pg.tap("#askBtn"); pg.wait_for_timeout(900); ok(f"{w}: the bubble opens quick feedback", "How are we doing?" in pg.inner_text("#dlg")); pg.screenshot(path=SHOTS + f"sv_quick_{w}.png")
        if w == 390:
            axe(pg, "#dlg", "quick feedback")
            pg.tap("[data-act=sendfb]"); pg.wait_for_timeout(300); ok("without stars it is not sent", pg.posts == [] and "tap a star" in pg.inner_text("#dlg"))
            pg.tap("#dlg .stars button:nth-child(4)"); pg.fill("#fbText", "The coffee was cold"); pg.keyboard.press("Escape"); pg.wait_for_timeout(700)
            pg.tap("#askBtn"); pg.wait_for_timeout(800); ok("closed half way: the stars and the words are still there", pg.input_value("#fbText") == "The coffee was cold" and pg.locator("#dlg .stars .on").count() == 4)
            pg.locator("#dlg .opts button", has_text="Food and dining").tap(); pg.wait_for_timeout(500); pg.screenshot(path=SHOTS + "sv_quick_filled.png")
            pg.tap("[data-act=sendfb]"); pg.wait_for_timeout(900); f = pg.posts[-1] if pg.posts else {}
            ok("sent as a star rating with its area and words", len(pg.posts) == 1 and f.get("rating") == 4 and f.get("topic") == "Food and dining" and f.get("text") == "The coffee was cold" and "kind" not in f, f)
            ok("the thank you stands on the sheet", "Thank you" in pg.inner_text("#dlg")); pg.tap("#dlg .reco button:nth-child(9)"); pg.wait_for_timeout(500); rid = pg.posts[-1]["cid"]
            pg.tap("#dlg .btn[data-act=close]"); pg.wait_for_timeout(600); pg.tap("#askBtn"); pg.wait_for_timeout(700); ok("the next one starts empty", pg.locator("#dlg .stars .on").count() == 0 and pg.input_value("#fbText") == "")
        c.close()

    # ---------- the last days: one question on the screen at a time ----------
    Q = lambda pg: pg.inner_text("#svQ").replace("\n", " ")
    N = lambda pg: pg.inner_text(".sv-top").upper()
    def star(pg, v, wait=1300): pg.tap(f'#svBox .stars button[data-v="{v}"]'); pg.clock.fast_forward(900); pg.wait_for_timeout(wait - 600)
    def on(pg): pg.tap("#svNext"); pg.wait_for_timeout(600)
    for w in (320, 360, 412):
        c, pg = page(w=w, at=END); ok(f"{w}: last days, no banner on the program page", pg.locator(".svb").count() == 0 and "How was your cruise" not in pg.inner_text("#p-program"))
        pg.evaluate("goTab('feedback', true)"); pg.wait_for_timeout(900); wide = []
        for i in range(10):
            wide.append(pg.evaluate(WIDE))
            if i == 6: star(pg, 4)
            elif i < 9: on(pg)
        ok(f"{w}: every question fits", max(wide) <= 0, wide); c.close()
    c, pg = page(at=END); pg.screenshot(path=SHOTS + "sv_lastdays.png"); pg.tap("#askBtn"); pg.wait_for_timeout(800); ok("last days: the feedback sheet leads to the survey, quick feedback stays below it", "REVIEW YOUR JOURNEY" in pg.inner_text("#dlg").upper() and pg.locator("#dlg .stars button").count() == 5); pg.screenshot(path=SHOTS + "sv_sheet_last.png"); pg.tap("#dlg [data-act=nudgego]"); pg.wait_for_timeout(900); ok("...and opens it", pg.locator("#svQ").count() == 1); pg.tap("#tabs [data-t=program]"); pg.wait_for_timeout(500)
    pg.evaluate("goTab('feedback', true)"); pg.wait_for_timeout(1000); ok("question 1 of 10, a full question about the cleanliness of the stateroom", "QUESTION 1 OF 10" in N(pg) and Q(pg) == "How would you rate the cleanliness of your stateroom?", [N(pg), Q(pg)]); ok("no way back from the first", pg.locator(".sv-back").is_hidden())
    ok("the button fits on the first screen", pg.evaluate("document.querySelector('#svNext').getBoundingClientRect().bottom < document.querySelector('#tabs').getBoundingClientRect().top")); axe(pg, "#p-feedback", "a star question"); pg.screenshot(path=SHOTS + "w1.png")
    star(pg, 2); ok("two stars: it waits and asks what we could have done better", "QUESTION 1 OF 10" in N(pg) and pg.locator("#svNoteBox").is_visible()); pg.fill("#svNote", "Dust under the bed"); pg.screenshot(path=SHOTS + "w2.png"); on(pg)
    ok("then the comfort of the stateroom", "comfortable" in Q(pg) and "QUESTION 2" in N(pg)); star(pg, 1); on(pg)
    ok("question 3: food and dining", "cuisine and dining" in Q(pg)); star(pg, 5); ok("three stars or more: it moves on by itself", "service" in Q(pg) and "QUESTION 4" in N(pg), Q(pg)); star(pg, 5); star(pg, 4); ok("excursions", "excursions" in Q(pg))
    pg.tap(".sv-back"); pg.wait_for_timeout(600); ok("back shows the answer that was given", "entertainment" in Q(pg) and pg.locator("#svBox .stars .on").count() == 4); on(pg)
    ok("a question can be skipped", pg.inner_text("#svNext").upper() == "SKIP THIS QUESTION"); on(pg)
    ok("the cruise overall cannot", "overall" in Q(pg)); on(pg); ok("...it says what is missing", "overall" in pg.inner_text("#e-sv")); star(pg, 3)
    ok("recommend, 0 to 10", "recommend" in Q(pg)); pg.screenshot(path=SHOTS + "w3.png"); axe(pg, "#p-feedback", "the recommend question"); pg.tap('[data-act=sreco][data-v="7"]'); pg.clock.fast_forward(800); pg.wait_for_timeout(600)
    ok("then one comment", "like to share" in Q(pg)); pg.fill("#svText", "Our room was cold"); pg.screenshot(path=SHOTS + "w4.png")
    pg.tap("#tabs [data-t=program]"); pg.wait_for_timeout(600); pg.tap("#askBtn"); pg.wait_for_timeout(800); ok("a look at the program: the feedback sheet offers to go on", "CONTINUE YOUR REVIEW" in pg.inner_text("#dlg").upper()); pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(600)
    pg.reload(); pg.wait_for_timeout(1500); pg.evaluate("goTab('feedback', true)"); pg.wait_for_timeout(900); ok("the app closed and opened again: the guest goes on at the same question, nothing is lost", "like to share" in Q(pg) and pg.input_value("#svText") == "Our room was cold", Q(pg)); on(pg)
    ok("last: with a name or anonymous", "QUESTION 10 OF 10" in N(pg) and "name" in Q(pg)); pg.tap("[data-act=sendsv]"); pg.wait_for_timeout(400); ok("the guest has to choose", pg.posts == [] and "include your name" in pg.inner_text("#e-sv"))
    pg.tap('[data-act=swho][data-v="1"]'); pg.wait_for_timeout(400); pg.tap("[data-act=sendsv]"); pg.wait_for_timeout(300); ok("with a name: the name is needed", pg.posts == [] and "type your name" in pg.inner_text("#e-sv"))
    pg.fill("#svName", "Example Guest"); pg.fill("#svRoom", "204"); pg.screenshot(path=SHOTS + "w5.png"); axe(pg, "#p-feedback", "the last question")
    pg.tap("[data-act=sendsv]"); pg.wait_for_timeout(1200); f = pg.posts[-1] if pg.posts else {}
    ok("one message with every answer", len(pg.posts) == 1 and f["kind"] == "survey" and f["rating"] == 3 and f["answers"] == {"Cleanliness": 2, "Food and dining": 5, "Service and crew": 5, "Stateroom": 1, "Entertainment": 4} and f["notes"] == {"Cleanliness": "Dust under the bed"} and f["recommend"] == 7 and f["text"] == "Our room was cold" and f["name"] == "Example Guest" and f["room"] == "204" and f["sid"] == MAGIC, f)
    ok("thank you", "Thank you" in pg.inner_text("#p-feedback")); pg.tap("#p-feedback [data-t=program]"); pg.wait_for_timeout(700); ok("no more way to a second survey, quick feedback stays", not pg.evaluate("surveyOpen()") and pg.locator("#askBtn").is_visible() and pg.locator(".band").is_visible())
    pg.reload(); pg.wait_for_timeout(1400); ok("also after opening the app again: one survey per phone", not pg.evaluate("surveyOpen()")); c.close()
    def quick(pg, reco=None):
        pg.evaluate("goTab('feedback', true)"); pg.wait_for_timeout(800)
        for _ in range(6): on(pg)
        star(pg, 5)
        if reco is None: on(pg)
        else: pg.tap(f'[data-act=sreco][data-v="{reco}"]'); pg.clock.fast_forward(800); pg.wait_for_timeout(500)
        on(pg)
    c, pg = page(at=END); quick(pg); pg.tap('[data-act=swho][data-v="1"]'); pg.fill("#svName", "Changed My Mind"); pg.tap('[data-act=swho][data-v="0"]'); pg.tap("[data-act=sendsv]"); pg.wait_for_timeout(900); f = pg.posts[-1] if pg.posts else {}
    ok("anonymous: a name typed before is not sent", f.get("name") == "" and f.get("room") == "" and f.get("answers") == {} and f.get("recommend") is None and "Changed" not in json.dumps(f), f); c.close()
    # a guest who answered the recommend question mid cruise and again in the survey counts once, with the newer answer
    c, pg = page(at=END, before=f"try {{ if (!localStorage.getItem('tc-daily-program-v6-reco-{MAGIC}')) localStorage.setItem('tc-daily-program-v6-reco-{MAGIC}', '{rid}'); }} catch(e){{}}"); quick(pg, 10); pg.tap('[data-act=swho][data-v="0"]'); pg.tap("[data-act=sendsv]"); pg.wait_for_timeout(900); ok("the survey names the earlier recommend answer", pg.posts[-1]["rid"] == rid, pg.posts[-1]); c.close()

    # ---------- a laptop ----------
    c, pg = page(w=1366, h=860, at=END, mobile=False); pg.screenshot(path=SHOTS + "sv_laptop.png"); ok("laptop: the bubble has its word beside it", "FEEDBACK" in pg.inner_text("#askBtn").upper())
    pg.click("#askBtn"); pg.wait_for_timeout(800); pg.screenshot(path=SHOTS + "sv_laptop_quick.png"); pg.click("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(600)
    pg.evaluate("goTab('feedback', true)"); pg.wait_for_timeout(900); pg.screenshot(path=SHOTS + "sv_laptop_survey.png", full_page=True); ok("laptop: fits", pg.evaluate(WIDE) <= 0); c.close()

    # ---------- the KPI page ----------
    c = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    rows = pg.request.get(B + "/api/feedback?sid=" + MAGIC).json()["feedback"]; mine = [f for f in rows if f["guest"] == "Example Guest"]
    ok("stored: five areas, the overall rating with the comment, the recommend answer, all in one set", len(mine) == 7 and len({f["set"] for f in mine}) == 1 and [f["text"] for f in mine if f["kind"] == "rating"] == ["Our room was cold"], mine)
    ok("the recommend answer of one phone is stored once, the newer one counts", [f["rating"] for f in rows if f["kind"] == "recommend"].count(8) == 0 and sorted(f["rating"] for f in rows if f["kind"] == "recommend") == [7, 10], [f for f in rows if f["kind"] == "recommend"])
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1200); pg.click("#cwNav [data-s=feedback]"); pg.wait_for_timeout(1200); t = pg.inner_text("#crew")
    ok("one guest with several low answers is one follow up", "KPI (1)" in pg.inner_text("#cwNav").replace("\n", " ") or "(1)" in pg.inner_text("#cwNav"), pg.inner_text("#cwNav"))
    ok("the follow up names every low area, the comment and the guest", all(x in t for x in ["Our room was cold", "Cleanliness: Dust under the bed", "Example Guest, stateroom 204"]) and "CLEANLINESS 2 OF 5" in t.upper() and "STATEROOM 1 OF 5" in t.upper(), t[-1500:])
    ok("the survey has its own block", "End of cruise survey" in t and "What they rated" in t); pg.screenshot(path=SHOTS + "sv_kpi.png", full_page=True)
    pg.click("[data-c=fbdone]"); pg.wait_for_timeout(500); pg.fill("#fuNote", "New heater, spoke with the guest"); pg.click("[data-c=fbsave]"); pg.wait_for_timeout(900)
    ok("handled once, all of it is handled", "(1)" not in pg.inner_text("#cwNav") and pg.locator("[data-c=fbdone]").count() == 0, pg.inner_text("#cwNav"))
    r = pg.request.post(B + "/api/reports", headers=H, data=json.dumps({"sid": MAGIC, "kind": "feedback"})); ok("the official report is made", r.ok, r.text()[:300])
    if r.ok: open(SHOTS + "sv_report.pdf", "wb").write(pg.request.get(B + "/api/reports/" + r.json()["report"]["id"] + "/file", headers=H).body())
    c.close(); ok("no script errors", errs == [], errs); br.close()
print("ALL PASS" if ok_all else "FAILED"); sys.exit(0 if ok_all else 1)
