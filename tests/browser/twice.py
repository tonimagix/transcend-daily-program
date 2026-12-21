"""Nothing is removed or changed by one click. Every such button asks first: one click turns it into a question,
the second click within five seconds does it. Publishing and a new access level ask on their own sheet."""
import os, sys, json, tempfile, time
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
def until(pg, expr, ms=9000):
    end = time.time() + ms / 1000
    while time.time() < end:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        pg.wait_for_timeout(150)
    return False
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:300]) if (extra != "" and not cond) else ""))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    c = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); pg = c.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    sent = []; pg.on("request", lambda r: sent.append(r.method + " " + r.url.split("/api/")[1].split("?")[0]) if "/api/" in r.url and r.method != "GET" else None)
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    # a low rating to follow up, sent the way a guest phone sends it
    pg.request.post(B + "/api/feedback", headers=H, data=json.dumps({"rating": 1, "topic": "Stateroom and cleanliness", "text": "Twice check", "day": 1, "sid": "2026-12-05-magic", "cid": "twice-check-0001"}))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(900)
    txt = lambda sel: pg.inner_text(sel).strip().lower()
    days = lambda: pg.locator(".cw-days [data-c=dsel]").count()
    evs = lambda: pg.locator(".er").count()
    def asks(name, sel, question, state, done):
        """One click asks and changes nothing. Waiting puts the usual words back. Two clicks do it."""
        usual = txt(sel); before = state(); pg.click(sel); pg.wait_for_timeout(250)
        ok(f"{name}: the first click only asks", question in txt(sel) and state() == before, [txt(sel), before, state()])
        ok(f"{name}: the waiting button looks different", "sure" in (pg.get_attribute(sel, "class") or ""))
        pg.wait_for_timeout(5400)
        ok(f"{name}: left alone for five seconds, it goes back and nothing happened", txt(sel) == usual and state() == before, [txt(sel), state()])
        pg.click(sel); pg.wait_for_timeout(250); pg.click(sel); pg.wait_for_timeout(700)
        ok(f"{name}: the second click does it", done(before), [before, state()])

    # ---------- the program editor ----------
    # Day 2 is looked at from here on. The day the editor opens on is today's, and on the last day of the cruise a draft with
    # one day less cannot show it, so after Discard the editor stands on another day than at the start.
    pg.click(".cw-days [data-c=dsel] >> nth=1"); pg.wait_for_timeout(400)
    n0 = evs()
    asks("remove an event", ".er >> nth=0 >> [data-c=delev]", "click again to remove", evs, lambda b: evs() == b - 1)
    # asking one button never answers another
    pg.click(".er >> nth=0 >> [data-c=delev]"); pg.wait_for_timeout(200); pg.click(".er >> nth=1 >> [data-c=delev]"); pg.wait_for_timeout(300)
    ok("two different buttons: the second one asks for itself, the first goes back, nothing is removed", evs() == n0 - 1 and txt(".er >> nth=0 >> [data-c=delev]") == "remove" and "click again" in txt(".er >> nth=1 >> [data-c=delev]"), [evs(), txt(".er >> nth=0 >> [data-c=delev]")])
    pg.wait_for_timeout(5300)
    # the screen redraws while a button waits: the count starts over
    pg.click(".er >> nth=0 >> [data-c=delev]"); pg.wait_for_timeout(200); pg.click("[data-c=addev]"); pg.wait_for_timeout(400)
    ok("the screen changed while a button waited: it shows its usual word again", txt(".er >> nth=0 >> [data-c=delev]") == "remove")
    e1 = evs(); pg.click(".er >> nth=0 >> [data-c=delev]"); pg.wait_for_timeout(300)
    ok("and one click after that still removes nothing", evs() == e1 and "click again" in txt(".er >> nth=0 >> [data-c=delev]"), [e1, evs()])
    pg.wait_for_timeout(5300)
    d0 = days()
    pg.click("[data-c=addday]"); pg.wait_for_timeout(300)
    ok("add a day: the first click only asks (the button sits right beside the days, easy to hit by accident)", days() == d0 and "click again" in txt("[data-c=addday]"), [days(), txt("[data-c=addday]")])
    pg.click("[data-c=addday]"); pg.wait_for_timeout(600); ok("add a day: the second click adds it", days() == d0 + 1, days())
    pg.click("[data-c=rmday]"); pg.wait_for_timeout(250); pg.click("[data-c=rmday]"); pg.wait_for_timeout(600); ok("and the empty day is removed again with two clicks", days() == d0, days())
    pg.click(".cw-days [data-c=dsel] >> nth=0"); pg.wait_for_timeout(400)
    asks("remove a day", "[data-c=rmday]", "click again to remove this day", days, lambda b: days() == b - 1)
    # the city page: write one by hand through the photo button, then replace and remove it
    c.route("**/api/workspace**", lambda r: (lambda resp: r.fulfill(status=resp.status, content_type="application/json", body=json.dumps({**resp.json(), "ai": True})))(r.fetch()))
    AI = {"city": {"port": "Frankfurt", "lead": "A trading city on the river Main.", "know": ["One."], "see": [["Old Bridge", "A stone bridge."]]}, "pick": [], "via": "own"}
    calls = []; c.route("**/api/city", lambda r: (calls.append(1), r.fulfill(status=200, content_type="application/json", body=json.dumps(AI)))[1])
    c.route("**/commons.wikimedia.org/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"query": {"pages": {}}})))
    pg.reload(); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(900)
    pg.click(".cw-city [data-c=cityai]"); until(pg, "!!document.querySelector('.cw-city .cw-ed')"); pg.wait_for_timeout(400)
    ok("city page: the first time there is nothing to lose, so one click writes it", len(calls) == 1 and "ask the ai again" in txt(".cw-city [data-c=cityai]"), [len(calls), txt(".cw-city [data-c=cityai]")])
    pg.click(".cw-city [data-c=cityai]"); pg.wait_for_timeout(400)
    ok("city page: asking the AI again would replace the text, so the first click only asks", len(calls) == 1 and "click again to replace this page" in txt(".cw-city [data-c=cityai]"), [len(calls), txt(".cw-city [data-c=cityai]")])
    pg.click(".cw-city [data-c=cityai]")
    for _ in range(40):
        if len(calls) == 2: break
        pg.wait_for_timeout(150)
    until(pg, "/ask the ai again/i.test(document.querySelector('.cw-city [data-c=cityai]').textContent)")
    ok("city page: the second click asks the AI", len(calls) == 2, len(calls))
    has = lambda: pg.locator(".cw-city .cw-ed").count()
    pg.click(".cw-city [data-c=cityrm]"); pg.wait_for_timeout(300)
    ok("remove a city page: the first click only asks", has() == 1 and "click again to remove" in txt(".cw-city [data-c=cityrm]"), txt(".cw-city [data-c=cityrm]"))
    pg.click(".cw-city [data-c=cityrm]"); pg.wait_for_timeout(600); ok("remove a city page: the second click does it", has() == 0)
    # discard
    pg.wait_for_timeout(1800); note = lambda: txt("#cwStatus")
    pg.click("#cwDiscard"); pg.wait_for_timeout(300); ok("discard: the first click only asks", "click again" in txt("#cwDiscard") and "not published" in note(), [txt("#cwDiscard"), note()])
    pg.click("#cwDiscard"); pg.wait_for_timeout(900); pg.click(".cw-days [data-c=dsel] >> nth=1"); pg.wait_for_timeout(400)
    ok("discard: the second click brings back what guests see", "all published" in note() and days() == d0 and evs() == n0, [note(), days(), evs(), d0, n0])
    pg.screenshot(path=SHOTS + "twice_program.png")

    # ---------- the sailing page ----------
    pg.click("[data-c=nav][data-s=settings]"); pg.wait_for_timeout(600)
    pg.click("[data-c=blank]"); pg.wait_for_timeout(300); pg.screenshot(path=SHOTS + "twice_sailing.png")
    ok("empty program: the first click only asks", "click again to empty your draft" in txt("[data-c=blank]") and pg.locator("#sfTitle").count() == 1)
    pg.click("[data-c=loadsample]"); pg.wait_for_timeout(300)
    ok("sample program: the first click only asks, and the other button went back", "click again to replace your draft" in txt("[data-c=loadsample]") and "start with an empty program" in txt("[data-c=blank]"))
    chooser = []; pg.on("filechooser", lambda f: chooser.append(f))
    pg.click("[data-c=import]"); pg.wait_for_timeout(400)
    ok("open a sailing file: the first click only asks, no file window yet", len(chooser) == 0 and "it replaces your draft" in txt("[data-c=import]"), [len(chooser), txt("[data-c=import]")])
    pg.click("[data-c=import]"); pg.wait_for_timeout(600); ok("open a sailing file: the second click opens the file window", len(chooser) == 1, len(chooser))
    pg.click("[data-c=blank]"); pg.wait_for_timeout(200); pg.click("[data-c=blank]"); pg.wait_for_timeout(700)
    ok("empty program: the second click empties the draft, and only the draft", days() == 1 and pg.request.get(B + "/api/program").json()["ver"] == 0, days())
    pg.click("#cwDiscard"); pg.wait_for_timeout(200); pg.click("#cwDiscard"); pg.wait_for_timeout(900)

    # ---------- publish: its own sheet, and nothing is live before the second step ----------
    pg.click("[data-c=nav][data-s=program]"); pg.wait_for_timeout(500)
    pg.evaluate("(() => { const el = document.querySelector('.er [data-f=title]'); el.textContent = 'Twice Check Title'; el.dispatchEvent(new Event('input',{bubbles:true})); })()"); pg.wait_for_timeout(1900)
    ok("typing in the editor changes the draft only: guests still see the old program", pg.request.get(B + "/api/program").json()["ver"] == 0 and "not published" in note())
    sent.clear(); pg.click("#cwPublish"); pg.wait_for_timeout(700)
    ok("publish: the first click shows what changes and asks, nothing is sent", "publish to guests?" in txt("#dlgTitle") and "Twice Check Title" in pg.inner_text("#dlg") and not any("PUT program" == s for s in sent), sent)
    pg.click("#dlg [data-act=close] >> nth=-1"); pg.wait_for_timeout(700)
    ok("publish: Not yet closes it and guests see no change", pg.request.get(B + "/api/program").json()["ver"] == 0)
    pg.click("#cwDiscard"); pg.wait_for_timeout(200); pg.click("#cwDiscard"); pg.wait_for_timeout(900)

    # ---------- the team ----------
    pg.click("[data-c=nav][data-s=team]"); pg.wait_for_timeout(900)
    rows = lambda: pg.locator(".people tbody tr").count(); r0 = rows()
    pg.click("[data-c=uadd]"); pg.wait_for_timeout(300); ok("add a person: empty form, nothing happens and it says why", "name and the email" in txt("#cwToast") and rows() == r0)
    pg.fill("#uName", "Twice Person"); pg.fill("#uEmail", "twice@transcend.test"); pg.select_option("#uRole", "executive"); sent.clear()
    pg.click("[data-c=uadd]"); pg.wait_for_timeout(300)
    ok("add a person: the first click only asks", "click again to add twice" in txt("[data-c=uadd]") and rows() == r0 and not sent, [txt("[data-c=uadd]"), sent])
    pg.click("[data-c=uadd]"); pg.wait_for_selector(".cw-code", timeout=6000); ok("add a person: the second click adds and shows the one-time code", rows() == r0 + 1)
    pg.click("#dlg [data-act=close] >> nth=0"); pg.wait_for_timeout(700)
    row = pg.locator(".people tbody tr", has_text="Twice Person"); role = lambda: row.locator("select").input_value()
    # access level: a sheet asks, the list shows the old level until the answer is yes
    sent.clear(); row.locator("select").select_option("management"); pg.wait_for_timeout(700)
    ok("access level: choosing another level asks first, nothing is sent, the list still shows the old level", "change this access level?" in txt("#dlgTitle") and not sent and role() == "executive", [sent, role()])
    ok("access level: the question says what the person will see", "program, guests, kpi, fraudprot, cruises, team, share" in txt("#dlg .lede"), txt("#dlg .lede")); pg.screenshot(path=SHOTS + "twice_level.png")
    pg.click("#dlg .btn.out"); pg.wait_for_timeout(700)
    level = lambda: [u for u in pg.request.get(B + "/api/users", headers=H).json()["users"] if u["email"] == "twice@transcend.test"][0]["role"]
    ok("access level: No keeps the old level", role() == "executive" and not sent and level() == "executive", [role(), sent])
    row.locator("select").select_option("management"); pg.wait_for_timeout(600); pg.click("[data-c=urolego]"); pg.wait_for_timeout(1200)
    saved = level()
    ok("access level: Yes changes it, on the server and in the list", saved == "management" and role() == "management" and "management access" in txt("#cwToast"), [saved, role(), txt("#cwToast")])
    # new code, remove access, give access back
    sent.clear(); row.locator("[data-c=ureset]").click(); pg.wait_for_timeout(300)
    ok("new code: the first click only asks", "click again for a new code" in row.locator("[data-c=ureset]").inner_text().lower() and not sent, sent)
    row.locator("[data-c=uoff]").click(); pg.wait_for_timeout(300)
    ok("remove access: the first click only asks, and the new code button went back", "click again to remove" in row.locator("[data-c=uoff]").inner_text().lower() and row.locator("[data-c=ureset]").inner_text().lower() == "new code" and not sent, sent)
    row.locator("[data-c=uoff]").click(); pg.wait_for_timeout(1000); ok("remove access: the second click removes it", row.locator("[data-c=uon]").count() == 1 and "can no longer sign in" in txt("#cwToast"))
    sent.clear(); row.locator("[data-c=uon]").click(); pg.wait_for_timeout(300)
    ok("give access back: the first click only asks", "click again to give access back" in row.locator("[data-c=uon]").inner_text().lower() and not sent, sent)
    row.locator("[data-c=uon]").click(); pg.wait_for_timeout(1000); ok("give access back: the second click does it", row.locator("[data-c=uoff]").count() == 1 and "can sign in again" in txt("#cwToast"))
    pg.screenshot(path=SHOTS + "twice_team.png", full_page=True)

    # ---------- follow up on a low rating ----------
    pg.click("[data-c=nav][data-s=feedback]"); pg.wait_for_timeout(1500)
    q = pg.locator(".q", has_text="Twice check").first; sent.clear()
    q.locator("[data-c=fbdone]").click(); pg.wait_for_timeout(600)
    ok("mark as handled: the first click opens a note and saves nothing", "mark as handled" in txt("#dlgTitle") and not sent, sent)
    pg.fill("#fuNote", "Checked twice"); pg.click("[data-c=fbsave]"); pg.wait_for_timeout(1200)
    q = pg.locator(".q", has_text="Twice check").first
    ok("mark as handled: Save does it", "handled by probe admin" in q.inner_text().lower(), q.inner_text())
    sent.clear(); q.locator("[data-c=fbreopen]").click(); pg.wait_for_timeout(300)
    ok("reopen: the first click only asks", "click again to reopen" in q.locator("[data-c=fbreopen]").inner_text().lower() and not sent, sent)
    q.locator("[data-c=fbreopen]").click(); pg.wait_for_timeout(1200)
    ok("reopen: the second click opens it again", pg.locator(".q", has_text="Twice check").first.locator("[data-c=fbdone]").count() == 1)
    ok("no page errors", not errs, errs[:3])
    br.close()
print("ALL PASS" if ok_all else "SOME CHECKS FAILED"); sys.exit(0 if ok_all else 1)
