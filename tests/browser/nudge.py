"""The survey of the last days opens by itself: from two days before the last day, a moment after the app opens, a phone that
has not sent its survey is shown the survey. It stays until it is sent: no Close button, no menu, no way around it. What
the guest answered stays on the phone, so they go on where they stopped. A word of thanks stands above every question.
A survey sent ends it for good; quick feedback or a "would you recommend" answer does not. The wizard itself: survey.py."""
import os, sys, json, tempfile, urllib.request
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get("TC_AXE") or ""
B = "http://localhost:8765"; ok_all = True; MAGIC = "2026-12-05-magic"
K = "tc-daily-program-v6"; NUDGE, REV, RECO = f"{K}-nudge-{MAGIC}", f"{K}-reviewed-{MAGIC}", f"{K}-reco-{MAGIC}"
EVE, LAST = "2026-12-11T17:05:00Z", "2026-12-12T07:05:00Z"      # 6:05 PM on the day before the last, 8:05 AM on the last day (ship time)
FIRST, FIRST_EARLY = "2026-12-10T17:05:00Z", "2026-12-10T16:30:00Z"      # two days before the last day: 6:05 PM and 5:30 PM
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
get = lambda u: json.load(urllib.request.urlopen(B + u))
FITS = """(() => { const bad = []; for (const e of document.querySelectorAll('#dlg, #dlg *')) { const r = e.getBoundingClientRect(); if (!r.width) continue;
  if (r.right > innerWidth + 0.5 || r.left < -0.5) bad.push(e.tagName + ' ' + e.className + ' ' + e.textContent.slice(0, 24)); } return bad; })()"""
ASKED = "!document.getElementById('p-feedback').hidden && !!document.querySelector('#p-feedback #svBox') && document.documentElement.classList.contains('svlock')"
FITS = "document.documentElement.scrollWidth - document.documentElement.clientWidth <= 0"
STEP = "(document.querySelector('#svBox .sv-top > .caps:last-child') || {textContent: ''}).textContent.trim()"
CHEER = "(document.querySelector('#svBox .sv-cheer') || {textContent: ''}).textContent.trim()"
SHOWN = "(e => !!e && getComputedStyle(e).display !== 'none')"

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w=390, h=844, at=EVE, url="/", before=None, routes=None):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=True, is_mobile=w < 1000, timezone_id="Europe/Berlin"); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
        if before: c.add_init_script(before)
        for pat, fn in (routes or []): pg.route(pat, fn)
        pg.clock.install(time=at); pg.goto(B + url); pg.wait_for_timeout(1300); return c, pg
    def until(pg, js, ms=4000):
        for _ in range(ms // 100):
            if pg.evaluate(js): return True
            pg.wait_for_timeout(100)
        return False
    def comes(pg): pg.clock.fast_forward(4000); return until(pg, ASKED, 3000)
    def never(pg): pg.clock.fast_forward(4000); pg.wait_for_timeout(300); pg.clock.fast_forward(61000); pg.wait_for_timeout(400); return not pg.evaluate(ASKED)
    def star(pg, n): pg.tap(f"#svBox .stars button:nth-child({n})"); pg.wait_for_timeout(150); pg.clock.fast_forward(1000); pg.wait_for_timeout(700)
    store = lambda pairs: "try { " + " ".join(f"localStorage.setItem('{k}', '{v}');" for k, v in pairs) + " } catch(e){}"
    ok("the server lets the survey through (no switch set)", "nudge" not in get("/api/program"))

    # ---------- the day before the last ----------
    c, pg = page()
    ok("it does not jump at the guest the second the app opens", not pg.evaluate(ASKED) and not pg.locator("#p-program").is_hidden())
    ok("a moment later the survey is there, by itself", comes(pg))
    pg.wait_for_timeout(700)
    ok("it starts at question 1 of 10", pg.evaluate(STEP) == "Question 1 of 10" and "cleanliness of your stateroom" in pg.inner_text("#p-feedback"), pg.evaluate(STEP))
    ok("the first line says what this is and how long it takes", pg.evaluate(CHEER) == "Your journey is coming to an end. Ten short questions, about two minutes.", pg.evaluate(CHEER))
    ok("no Close button anywhere, and no sheet", pg.locator("#p-feedback [data-act=close]").count() == 0 and not pg.evaluate("document.getElementById('dlg').open"))
    ok("the menu and the feedback bubble are gone", not pg.evaluate(SHOWN + "(document.getElementById('tabs'))") and not pg.evaluate(SHOWN + "(document.getElementById('askBtn'))"))
    ok("the survey fits a phone", pg.evaluate(FITS)); pg.screenshot(path=SHOTS + "nudge_survey_1.png")
    if AXE:
        pg.add_script_tag(path=AXE); res = pg.evaluate("axe.run(document.querySelector('#p-feedback'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.length))")
        ok("the survey passes the accessibility check", res == [], res)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300); pg.evaluate("goTab('program')"); pg.evaluate("goTab('route', true)"); pg.wait_for_timeout(300)
    ok("there is no way to another page: the survey stays", pg.evaluate(ASKED) and pg.locator("#p-program").is_hidden())
    pg.clock.fast_forward(25 * 60000); pg.wait_for_timeout(400); ok("25 minutes later it is still there", pg.evaluate(ASKED))
    # answers, a word of thanks on the way, and the place is kept
    star(pg, 5); ok("five stars move on to question 2", pg.evaluate(STEP) == "Question 2 of 10", pg.evaluate(STEP))
    ok("...with a word of thanks", pg.evaluate(CHEER) == "Thank you. That is a great start.", pg.evaluate(CHEER))
    star(pg, 4); star(pg, 5); star(pg, 4); star(pg, 5)
    ok("question 6 says: halfway", pg.evaluate(STEP) == "Question 6 of 10" and pg.evaluate(CHEER) == "You are halfway there.", [pg.evaluate(STEP), pg.evaluate(CHEER)])
    pg.screenshot(path=SHOTS + "nudge_survey_6.png")
    words = pg.evaluate("CHEER.slice()"); ok("every question has its line, none of them long", len(words) == 10 and all(0 < len(x) <= 74 for x in words), words)
    pg.reload(); pg.wait_for_timeout(1300)
    ok("the app is closed and opened again: the survey comes back", comes(pg))
    pg.wait_for_timeout(500)
    ok("...at the question where the guest stopped, with the answers kept", pg.evaluate(STEP) == "Question 6 of 10" and pg.evaluate("sv.a['Cleanliness'] === 5 && sv.a['Stateroom'] === 4 && Object.keys(sv.a).length === 5"), pg.evaluate("JSON.stringify(sv)"))
    pg.tap("[data-act=svback]"); pg.wait_for_timeout(600); ok("Back still works inside the survey", pg.evaluate(STEP) == "Question 5 of 10")
    pg.evaluate("sv.a[WHOLE] = 5; sv.step = 9; svSave(); svGo(9)"); pg.wait_for_timeout(500)
    ok("the last question says so", pg.evaluate(CHEER) == "Last question. Thank you for your time.", pg.evaluate(CHEER))
    pg.tap("[data-act=swho][data-v='0']"); pg.tap('[data-act="sendsv"]'); pg.wait_for_timeout(900)
    ok("sent: the thank you page is up", "Thank you" in pg.inner_text("#p-feedback") and pg.evaluate(f"localStorage.getItem('{REV}')") == "1")
    ok("...and the menu is back", pg.evaluate(SHOWN + "(document.getElementById('tabs'))") and not pg.evaluate("document.documentElement.classList.contains('svlock')"))
    pg.tap("#p-feedback [data-act=tab]"); pg.wait_for_timeout(700); ok("Back to the program works", not pg.locator("#p-program").is_hidden())
    pg.clock.fast_forward(3 * 3600000); pg.wait_for_timeout(500); pg.clock.fast_forward(61000); pg.wait_for_timeout(400)
    ok("after the survey it does not come back, even hours later", not pg.evaluate(ASKED))
    pg.reload(); pg.wait_for_timeout(1300); ok("...nor when the app opens again", never(pg))
    c.close()

    # ---------- which days ----------
    c, pg = page(at=FIRST_EARLY); ok("two days before the last day: it comes", comes(pg)); c.close()
    c, pg = page(at="2026-12-10T08:05:00Z"); ok("the morning two days before the last day: it comes", comes(pg)); c.close()
    c, pg = page(at=LAST); ok("the last morning: it comes", comes(pg)); c.close()
    for at, name in (("2026-12-09T18:05:00Z", "three days before the last day, in the evening"), ("2026-12-08T17:05:00Z", "the middle of the cruise")):
        c, pg = page(at=at); ok(f"{name}: no survey by itself", never(pg) and pg.evaluate(SHOWN + "(document.getElementById('tabs'))")); c.close()
    c, pg = page(at="2026-12-09T22:58:30Z"); ok("the evening before: nothing yet", never(pg)); pg.clock.fast_forward(3 * 60000); pg.wait_for_timeout(500)
    ok("...and after midnight, ship time, it comes", until(pg, ASKED, 3000)); c.close()

    # ---------- where it never shows ----------
    c, pg = page(before=store([(RECO, "1")])); ok("a phone that only answered 'would you recommend' earlier still gets it", comes(pg)); c.close()
    c, pg = page(before=store([(REV, "1")])); ok("a phone that sent its survey does not", never(pg)); c.close()
    c, pg = page(before=store([("tc-team", "1")])); ok("a phone of the team does not", never(pg)); c.close()
    c, pg = page(url="/?as=2026-12-07T14:30"); ok("the demo link (the one sent to the CEO) never shows it", never(pg)); c.close()
    off = lambda route: route.fulfill(json={**route.fetch().json(), "nudge": 0})
    c, pg = page(routes=[("**/api/program", off)]); ok("the server can switch it off for every phone at once", never(pg) and pg.evaluate(SHOWN + "(document.getElementById('tabs'))")); c.close()
    c, pg = page(routes=[("**/api/program", lambda route: route.abort())]); ok("no connection to the ship's server: it waits", never(pg)); c.close()
    c, pg = page(); pg.tap("#dayBody .row"); pg.wait_for_timeout(800); pg.clock.fast_forward(4000); pg.wait_for_timeout(500)
    ok("a sheet the guest opened stays: the survey waits", pg.evaluate("document.getElementById('dlg').open") and not pg.evaluate(ASKED))
    pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(700); pg.clock.fast_forward(61000)
    ok("when that sheet is closed, it comes at the next look", until(pg, ASKED, 3000)); c.close()

    # ---------- small phones, larger text, a laptop ----------
    for w, h in ((320, 640), (360, 740), (412, 915)):
        c, pg = page(w, h); comes(pg); pg.wait_for_timeout(600)
        ok(f"{w} px wide: nothing off the screen, the line and the stars are in view", pg.evaluate(FITS) and pg.evaluate("(() => { const a = document.querySelector('#svBox .sv-cheer').getBoundingClientRect(), b = document.querySelector('#svBox .stars').getBoundingClientRect(); return a.top >= 0 && a.right <= innerWidth && b.bottom <= innerHeight; })()"))
        pg.screenshot(path=SHOTS + f"nudge_{w}.png"); c.close()
    c, pg = page(before=store([(f"{K}-big", "1")])); comes(pg); pg.wait_for_timeout(600)
    ok("larger text: nothing off the screen", pg.evaluate("document.documentElement.hasAttribute('data-big')") and pg.evaluate(FITS)); c.close()
    c, pg = page(1366, 900); comes(pg); pg.wait_for_timeout(600)
    ok("a laptop: it shows, fits, and the menu is gone", pg.evaluate(FITS) and not pg.evaluate(SHOWN + "(document.getElementById('tabs'))")); pg.screenshot(path=SHOTS + "nudge_laptop.png"); c.close()

    ok("no errors on any page", errs == [], errs[:5])
    br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
