"""A guest sees a cruise only between its start and its end. Before, after and between two cruises the phone shows the
welcome page: no schedule, no itinerary, no cruise name. The swap happens by itself while the app is open, with and
without a connection, and the team can move it with two fields. One exception the team sets per cruise: a cruise that
is open for guests before its start. The server and the phone stand at the same moment here, as they do on board."""
import os, sys, json, tempfile, time
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
MAGIC = "2026-12-05-magic"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
def until(pg, expr, ms=9000):
    end = time.time() + ms / 1000
    while time.time() < end:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        pg.wait_for_timeout(150)
    return False
STATE = """({closed: TC.closed, h1: ((document.querySelector('#p-program h1') || {}).innerText || '').replace(/\\s+/g, ' '), line: ((document.querySelector('.closedpg p') || {}).innerText || '').replace(/\\s+/g, ' '),
  tabs: getComputedStyle(document.querySelector('#tabs')).display, days: document.querySelectorAll('#track .day').length, text: document.querySelector('#app').innerText})"""
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; rq = p.request.new_context()
    server_at = lambda at: rq.get(B + "/__clock?at=" + at.replace("+", "%2B"))
    if rq.get(B + "/api/setup").json().get("needed"): rq.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: rq.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    def phone(at, path="/", **kw):
        server_at(at); c = br.new_context(viewport={"width": 390, "height": 844}, service_workers="block", has_touch=True, is_mobile=True, **kw); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); sent = []; pg.on("request", lambda r: sent.append(r.url.split("/api/")[1].split("?")[0]) if "/api/" in r.url else None)
        pg.clock.install(time=at); pg.goto(B + path); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(900); return c, pg, sent
    def move(pg, at, seconds=61):
        """The moment moves on: for the server and, by the same number of seconds, on the phone."""
        server_at(at); pg.clock.fast_forward(seconds * 1000); pg.wait_for_timeout(1800)
    gone = lambda s: s["days"] == 0 and s["tabs"] == "none" and not any(w in s["text"] for w in ("Frankfurt", "Nürnberg", "Christmas", "Magic", "Itinerary"))

    # ---------- open for guests before its start. The cruise that came with the app is: guests see it the evening before ----------
    EVE = "2026-12-04T21:45:00+01:00"
    c, pg, sent = phone(EVE); s = pg.evaluate(STATE)
    ok("the evening before: the cruise is open and says that it begins tomorrow", not s["closed"] and s["h1"] == "Your cruise begins tomorrow" and s["days"] == 3 and s["tabs"] != "none" and "Your cruise begins Saturday, December 5 in Frankfurt." in s["text"], s)
    ok("the server says the same: this cruise, and the minute it starts", (lambda r: r["sid"] == MAGIC and r["program"] is None and r["opens"] == "2026-12-05T12:00")(rq.get(B + "/api/program").json()))
    pg.screenshot(path=SHOTS + "early_evening_before.png")
    n0 = sent.count("program")
    for _ in range(3): pg.clock.fast_forward(60000); pg.wait_for_timeout(500)
    ok("while it waits for its start the phone asks the server at its usual pace, not every half minute", sent.count("program") - n0 <= 2 and not pg.evaluate("TC.closed"), sent.count("program") - n0)
    pg.tap("#dayBody .offday [data-act=day]"); pg.wait_for_timeout(800); s = pg.evaluate(STATE)
    ok("one tap further: tomorrow's program, the first day of the cruise", s["h1"] == "Tomorrow in Frankfurt" and "General Boarding Begins" in s["text"], s)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(900)
    ok("and the itinerary of the cruise", pg.locator("#p-route .stop").count() == 8, pg.locator("#p-route .stop").count())
    c.close()
    c, pg, sent = phone("2026-12-05T11:59:00+01:00"); s = pg.evaluate(STATE)
    ok("first day, a minute before the start: the first day is on the page", not s["closed"] and s["h1"] == "Today in Frankfurt" and "General Boarding Begins" in s["text"], s)
    move(pg, "2026-12-05T12:00:05+01:00"); s = pg.evaluate(STATE)
    ok("12:00 PM: the cruise starts and the page stays as it is", not s["closed"] and s["h1"] == "Today in Frankfurt" and s["days"] == 3, s)
    c.close()
    def bare(at, script=None, cut=False):
        server_at(at); c = br.new_context(viewport={"width": 390, "height": 844}, service_workers="block", has_touch=True, is_mobile=True)
        if script: c.add_init_script(script)
        pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
        if cut: pg.route("**/api/**", lambda r: r.abort())
        pg.clock.install(time=at); pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(1200); return c, pg
    c, pg = bare(EVE, cut=True); s = pg.evaluate(STATE)
    ok("a phone that cannot reach the server opens it too, from the file it came with", not s["closed"] and s["h1"] == "Your cruise begins tomorrow", s)
    c.close()
    c, pg = bare(EVE, script="try { localStorage.setItem('tc-daily-program-v6-hold', '2026-12-05T12:00'); } catch(e){}"); s = pg.evaluate(STATE)
    ok("a phone that was told on an earlier day to wait until noon opens it with the first answer", not s["closed"] and s["h1"] == "Your cruise begins tomorrow" and pg.evaluate("localStorage.getItem('tc-daily-program-v6-hold')") is None, s)
    c.close()
    c, pg = bare("2026-12-13T09:00:00+01:00", cut=True); s = pg.evaluate(STATE)
    ok("after its end the cruise does not come back, with or without a connection", s["closed"] and gone(s), s)
    c.close()
    # the workspace says what guests see, and the choice is one tap in Change times
    server_at(EVE); cw = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); wp = cw.new_page(); wp.on("pageerror", lambda e: errs.append(str(e)))
    wp.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    wp.goto(B + "/#crew"); wp.wait_for_selector("body.crewmode", timeout=9000); wp.wait_for_timeout(1200)
    w = wp.request.get(B + "/api/workspace").json(); card = [x for x in w["cruises"] if x["sid"] == MAGIC][0]
    ok("the workspace knows that guests see the cruise, though it has not started", w["live"] == MAGIC and card["state"] == "coming" and card["early"] is True and card["a"] == "2026-12-05T12:00", [w["live"], card])
    ok("the bar says that it is open for guests now, and when the cruise starts", "open for guests now. the cruise starts sat, dec 5, 12:00 pm" in wp.inner_text("#cwCruise").lower(), wp.inner_text("#cwCruise"))
    wp.click("#cwNav [data-s=settings]"); wp.wait_for_timeout(700)
    ok("the list of cruises says the same", "coming, guests see it now" in wp.inner_text(".mx.cruises tbody").lower() and "no cruise is running right now" not in wp.inner_text("#cwMain").lower(), wp.inner_text(".mx.cruises tbody"))
    wp.screenshot(path=SHOTS + "early_workspace.png")
    choice = "[...document.querySelectorAll('#tmEarly button')].map(b => [b.textContent, b.getAttribute('aria-pressed')])"
    def times_sheet(): wp.click(".mx.cruises [data-c=times][data-sid='" + MAGIC + "']"); until(wp, "!!document.querySelector('#dlg[open] #tmFrom')"); wp.wait_for_timeout(700)
    times_sheet()
    ok("Change times asks one more thing for a cruise that has not started, and shows what is set", wp.evaluate(choice) == [["From its start", "false"], ["Before its start too", "true"]] and wp.input_value("#tmFrom") == "12:00", wp.evaluate(choice))
    wp.screenshot(path=SHOTS + "early_times_sheet.png")
    c, pg, sent = phone(EVE)                                                    # a guest has the app open while the team changes it
    wp.click("#tmEarly [data-v='0']"); ok("one tap changes the choice, and nothing is sent before Save", wp.evaluate(choice) == [["From its start", "true"], ["Before its start too", "false"]] and rq.get(B + "/api/program").json()["sid"] == MAGIC, wp.evaluate(choice))
    wp.click("[data-c=timesgo]"); until(wp, "/Times saved/.test(document.getElementById('cwToast').textContent)")
    r = rq.get(B + "/api/program").json()
    ok("From its start: the server gives nothing of the cruise away until it starts", r["sid"] == "" and r["program"] is None and r["opens"] == "2026-12-05T12:00", r)
    ok("the bar says from when guests see it", "coming. guests see it from sat, dec 5, 12:00 pm" in wp.inner_text("#cwCruise").lower() and "no cruise is running right now" in wp.inner_text("#cwMain").lower(), wp.inner_text("#cwCruise"))
    pg.clock.fast_forward(91000); pg.wait_for_timeout(1800); s = pg.evaluate(STATE)
    ok("the open phone follows within a minute and a half: the welcome page", s["closed"] and s["line"] == "Your daily program will be ready for you Saturday, December 5 at 12:00 PM." and gone(s), s)
    times_sheet(); ok("the sheet shows the new choice", wp.evaluate(choice) == [["From its start", "true"], ["Before its start too", "false"]], wp.evaluate(choice))
    wp.click("#tmEarly [data-v='1']"); wp.click("[data-c=timesgo]"); until(wp, "/Guests see this cruise now/.test(document.getElementById('cwToast').textContent)")
    w = wp.request.get(B + "/api/workspace").json()
    ok("Before its start too: saved, and the workspace says that guests see it now", w["live"] == MAGIC and "open for guests now" in wp.inner_text("#cwCruise").lower() and "saved. guests see this cruise now." in wp.inner_text("#cwToast").lower(), [w["live"], wp.inner_text("#cwCruise"), wp.inner_text("#cwToast")])
    ok("the activity list says who opened it", any(x["kind"] == "times" and x["detail"].endswith("starts 12:00 PM, ends 12:00 PM, open for guests before it starts") for x in w["activity"]), [x["detail"] for x in w["activity"] if x["kind"] == "times"][:3])
    pg.clock.fast_forward(91000); pg.wait_for_timeout(1800); s = pg.evaluate(STATE)
    ok("the open phone follows again: the cruise is back, and it begins tomorrow", not s["closed"] and s["h1"] == "Your cruise begins tomorrow" and s["days"] == 3, s)
    c.close(); cw.close()
    # the rest of this file is about cruises that open at their start
    r = rq.put(B + "/api/cruises/" + MAGIC + "/times", headers=H, data=json.dumps({"from": "12:00", "until": "12:00", "early": False})); ok("closed again until its start", r.status == 200 and r.json()["early"] is False, r.text()[:200])

    # ---------- the cruise that came with the app: starts Saturday, December 5 at 12:00 PM, ends Saturday, December 12 at 12:00 PM ----------
    a = rq.get(B + "/api/program").json()
    c, pg, sent = phone("2026-12-05T11:59:00+01:00"); s = pg.evaluate(STATE)
    ok("a minute before the cruise starts: the welcome page, and it says the program opens today at 12:00 PM", s["closed"] and s["h1"] == "Welcome on board" and s["line"] == "Your daily program will be ready for you today at 12:00 PM." and gone(s), s)
    ok("the server says the same and gives nothing of the cruise away", (lambda r: r["sid"] == "" and r["program"] is None and r["opens"] == "2026-12-05T12:00")(rq.get(B + "/api/program").json()))
    pg.screenshot(path=SHOTS + "swap_welcome.png")
    ok("nothing is counted while no cruise is running", "track" not in sent, sent)
    move(pg, "2026-12-05T12:00:05+01:00"); s = pg.evaluate(STATE)
    ok("12:00 PM: the cruise opens by itself, on its first day, without a reload", not s["closed"] and s["h1"] == "Today in Frankfurt" and s["days"] == 3 and s["tabs"] != "none", s)
    ok("and the first events of the day are there", "General Boarding Begins" in s["text"], s["text"][:300])
    c.close()

    c, pg, sent = phone("2026-12-05T11:58:00+01:00"); c.set_offline(True); pg.clock.fast_forward(125000); pg.wait_for_timeout(1500); s = pg.evaluate(STATE)
    ok("no connection at 12:00 PM: the phone opens the cruise by its own clock", not s["closed"] and s["h1"] == "Today in Frankfurt", s)
    c.close()

    c, pg, sent = phone("2026-12-12T11:59:00+01:00"); s = pg.evaluate(STATE)
    ok("last day, 11:59 AM: the cruise is still on", not s["closed"] and s["h1"] == "Today in Nürnberg", s)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(600)
    move(pg, "2026-12-12T12:01:05+01:00", 125); s = pg.evaluate(STATE)
    ok("12:01 PM: the cruise is gone by itself, also for a guest who was on the itinerary page", s["closed"] and s["h1"] == "Welcome on board" and s["line"] == "Your daily program will be ready for you when your journey begins." and gone(s) and pg.evaluate("document.getElementById('p-route').hidden"), s)
    c.close()

    c, pg, sent = phone("2026-12-12T11:58:00+01:00"); c.set_offline(True); pg.clock.fast_forward(4 * 60000); pg.wait_for_timeout(1500); s = pg.evaluate(STATE)
    ok("no connection at the end: the phone closes the cruise by its own clock", s["closed"] and gone(s), s)
    c.close()

    # ---------- the link with a shown moment (the one sent to the CEO) keeps working on any day ----------
    c, pg, sent = phone("2026-12-04T20:00:00+01:00"); pg.goto(B + "/?as=2026-12-07T14:30"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(1200); s = pg.evaluate(STATE)
    ok("a shown moment in the middle of the cruise opens the cruise, though today is the day before", not s["closed"] and s["h1"] == "Today in Wertheim" and "Mulled Wine Masterclass" in s["text"], s)
    c.close()

    # ---------- the team moves the start: two fields, live at once ----------
    r = rq.put(B + "/api/cruises/" + MAGIC + "/times", headers=H, data=json.dumps({"from": "14:00", "until": "12:00"}))
    ok("change times: saved", r.status == 200 and r.json()["a"] == "2026-12-05T14:00", r.text()[:200])
    c, pg, sent = phone("2026-12-05T12:30:00+01:00"); s = pg.evaluate(STATE)
    ok("the start was moved to 2:00 PM: at 12:30 PM a phone shows the welcome page, though the file it came with says noon", s["closed"] and s["line"] == "Your daily program will be ready for you today at 2:00 PM." and gone(s), s)
    pg.route("**/api/program**", lambda r: r.abort()); pg.reload(); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(900); s = pg.evaluate(STATE)
    ok("opened again without a connection: it remembers and stays on the welcome page", s["closed"] and s["line"] == "Your daily program will be ready for you today at 2:00 PM.", s)
    c.close()
    c, pg, sent = phone("2026-12-05T13:59:00+01:00"); move(pg, "2026-12-05T14:00:05+01:00"); s = pg.evaluate(STATE)
    ok("2:00 PM: the cruise opens, with the times the team set", not s["closed"] and s["h1"] == "Today in Frankfurt", s)
    c.close()
    rq.put(B + "/api/cruises/" + MAGIC + "/times", headers=H, data=json.dumps({"from": "12:00", "until": "12:00"}))

    # ---------- two cruises: the swap at noon on the day one ends and the next begins ----------
    c, pg, sent = phone("2026-12-08T09:00:00+01:00"); nxt = pg.evaluate("(() => { const p = TC.sample(); p.sid = 'c-next'; p.title = 'Next Charter'; p.name = 'Next group'; p.start = '2026-12-12'; p.from = '12:00'; p.until = '12:00'; return p; })()"); c.close()
    r1 = rq.put(B + "/api/draft", headers=H, data=json.dumps({"sid": "c-next", "draft": nxt, "ver": 0})); r2 = rq.put(B + "/api/program", headers=H, data=json.dumps({"program": nxt, "base": 0, "summary": "Next cruise"}))
    ok("a second cruise is published for the day the first one ends", r1.status == 200 and r2.status == 200, [r1.status, r2.text()[:200]])
    first_port = nxt["days"][0]["port"]
    c, pg, sent = phone("2026-12-12T11:59:00+01:00"); s = pg.evaluate(STATE)
    ok("swap day, 11:59 AM: guests still see the cruise that is ending, and nothing of the next one", s["h1"] == "Today in Nürnberg" and "Next Charter" not in s["text"] and first_port not in s["text"], s)
    move(pg, "2026-12-12T12:00:05+01:00"); s = pg.evaluate(STATE)
    ok("swap day, 12:00 PM: the next cruise is on, day one, and nothing of the old one", not s["closed"] and s["h1"] == "Today in " + first_port and "Nürnberg" not in s["text"] and s["days"] == 3, s)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(900); rt = pg.inner_text("#p-route")
    ok("its itinerary is its own", first_port in rt and "Frankfurt" not in rt and "Wertheim" not in rt, rt[:200])
    ok("the name the team uses among themselves is not on the phone", "Next group" not in pg.inner_text("#app") and "Next group" not in json.dumps(pg.evaluate("TC.program")))
    pg.screenshot(path=SHOTS + "swap_next.png"); c.close()
    # a phone that was last used on the old cruise and opens after the swap, without a connection: nothing of the old cruise
    c, pg, sent = phone("2026-12-12T10:00:00+01:00"); pg.route("**/api/program**", lambda r: r.abort()); pg.clock.fast_forward(3 * 3600 * 1000); pg.reload(); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(900); s = pg.evaluate(STATE)
    ok("a phone last used on the old cruise, opened after the swap without a connection: the old cruise does not show", s["closed"] and gone(s), s)
    c.close()
    # the new cruise starts half an hour earlier: one field on the new cruise moves the swap
    r = rq.put(B + "/api/cruises/c-next/times", headers=H, data=json.dumps({"from": "11:30", "until": "12:00"})); ok("the swap is moved to 11:30 AM with one field", r.status == 200 and r.json()["a"] == "2026-12-12T11:30")
    c, pg, sent = phone("2026-12-12T11:29:00+01:00"); s = pg.evaluate(STATE); ok("11:29 AM: the old cruise", s["h1"] == "Today in Nürnberg", s)
    move(pg, "2026-12-12T11:30:05+01:00"); s = pg.evaluate(STATE)
    ok("11:30 AM: the new cruise, though the old one would have run until noon", s["h1"] == "Today in " + first_port and "Nürnberg" not in s["text"], s)
    c.close()
    # between the end of one cruise and a later start of the next: the welcome page, with the hour the program opens
    rq.put(B + "/api/cruises/c-next/times", headers=H, data=json.dumps({"from": "13:00", "until": "12:00"}))
    c, pg, sent = phone("2026-12-12T12:30:00+01:00"); s = pg.evaluate(STATE)
    ok("a gap between two cruises: neither of them shows, only when the program opens", s["closed"] and s["line"] == "Your daily program will be ready for you today at 1:00 PM." and gone(s) and first_port not in s["text"], s)
    c.close()

    # ---------- the workspace says what guests see ----------
    c = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    server_at("2026-12-12T12:30:00+01:00"); pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1200)
    w = pg.request.get(B + "/api/workspace").json()
    ok("between two cruises the workspace opens the next one and knows that guests see none", w["live"] == "" and w["near"] == "c-next" and w["cruise"] == "c-next" and w["opens"] == "2026-12-12T13:00", [w["live"], w["near"], w["cruise"], w["opens"]])
    ok("the bar says from when guests see the open cruise", "coming. guests see it from sat, dec 12, 1:00 pm" in pg.inner_text("#cwCruise").lower(), pg.inner_text("#cwCruise"))
    pg.click("#cwNav [data-s=settings]"); pg.wait_for_timeout(700)
    ok("the list says that no cruise is running and until when guests see the welcome page", "no cruise is running right now. guests see the welcome page until sat, dec 12, 2026, 1:00 pm" in pg.inner_text("#cwMain").lower(), pg.inner_text("#cwMain")[:600])
    # change times from the list: a sheet with two fields, one button
    sent = []; pg.on("request", lambda r: sent.append(r.method + " " + r.url.split("/api/")[1].split("?")[0]) if "/api/" in r.url and r.method != "GET" else None)
    pg.click(".mx.cruises [data-c=times][data-sid='" + MAGIC + "']"); until(pg, "!!document.querySelector('#dlg[open] #tmFrom')")
    ok("a cruise that is over is not asked whether it opens before its start", pg.locator("#tmEarly").count() == 0 and pg.locator("#dlg #tmUntil").count() == 1)
    pg.click("#dlg [data-act=close]"); until(pg, "!document.querySelector('#dlg[open]')"); pg.wait_for_timeout(500)
    pg.click(".mx.cruises [data-c=times][data-sid=c-next]"); until(pg, "!!document.querySelector('#dlg[open] #tmFrom')")
    ok("change times: the sheet names the cruise and its two days, and nothing is sent yet", "next group" in pg.inner_text("#dlg").lower() and "starts saturday, december 12 at" in pg.inner_text("#dlg").lower() and "ends saturday, december 19 at" in pg.inner_text("#dlg").lower() and pg.input_value("#tmFrom") == "13:00" and not sent, pg.inner_text("#dlg")[:300])
    pg.wait_for_timeout(700); pg.screenshot(path=SHOTS + "swap_times.png")
    pg.fill("#tmFrom", "12:00"); pg.click("[data-c=timesgo]"); until(pg, "/Times saved/.test(document.getElementById('cwToast').textContent)")
    w = pg.request.get(B + "/api/workspace").json()
    ok("change times: saved, and the cruise is on at once", sent == ["PUT cruises/c-next/times"] and w["live"] == "c-next" and "guests see this cruise now" in pg.inner_text("#cwCruise").lower(), [sent, w["live"], pg.inner_text("#cwCruise")])
    ok("the list shows the new time", "12:00 PM" in pg.inner_text(".mx.cruises tbody tr:nth-child(2)"), pg.inner_text(".mx.cruises tbody"))
    ok("the activity list says who changed the times", any(x["kind"] == "times" and "Next group: starts 12:00 PM, ends 12:00 PM" in x["detail"] for x in w["activity"]), [x for x in w["activity"] if x["kind"] == "times"][:2])
    c.close()
    ok("no errors on any page", not errs, errs[:3])
    server_at("2026-12-08T09:00:00+01:00"); br.close()
print("ALL PASSED" if ok_all else "SOME FAILED"); sys.exit(0 if ok_all else 1)
