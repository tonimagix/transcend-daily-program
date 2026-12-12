"""The review reminder: from 6:00 PM two days before the last day, a phone that has not left a review in these last days
is asked to leave one ("How was your cruise?", one button to the review page). Once a day at most: that evening, the day
before the last, and the last morning. A rating sent in these days ends it for good; a rating from earlier in the cruise
or a "would you recommend" answer does not. It closes only with its Close button. In these days the review page asks
about the cruise as a whole, with "The whole cruise" already chosen."""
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
ASKED = "!!document.querySelector('#dlg[open] [data-act=nudgego]')"
SHEET = "(document.querySelector('#dlg[open]') || {innerText: ''}).innerText.replace(/\\s+/g, ' ').trim()"

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w=390, h=844, at=EVE, url="/", before=None, routes=None):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=True, is_mobile=True, timezone_id="Europe/Berlin"); pg = c.new_page()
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
    state = lambda pg: json.loads(pg.evaluate(f"localStorage.getItem('{NUDGE}')") or "null")
    store = lambda pairs: "try { " + " ".join(f"localStorage.setItem('{k}', '{v}');" for k, v in pairs) + " } catch(e){}"
    ok("the server lets the reminder through (no switch set)", "nudge" not in get("/api/program"))

    # ---------- two days before the last day, from 6:00 PM ----------
    c, pg = page(at=FIRST_EARLY)
    ok("5:30 PM two days before the last day: not yet", never(pg) and state(pg) is None)
    pg.clock.fast_forward(31 * 60000); pg.wait_for_timeout(300); pg.clock.fast_forward(61000)
    ok("6:00 PM: it comes by itself at the next look, without opening the app again", until(pg, ASKED, 3000), pg.evaluate(SHEET)[:120])
    pg.wait_for_timeout(500); t = pg.evaluate(SHEET)
    ok("...and it says the cruise is coming to an end", "Your cruise is coming to an end. Please take a minute to leave a review." in t, t)
    c.close()

    # ---------- the day before the last ----------
    c, pg = page()
    ok("it does not jump at the guest the second the app opens", not pg.evaluate("document.getElementById('dlg').open"))
    ok("a moment later it is there", comes(pg))
    pg.wait_for_timeout(600); t = pg.evaluate(SHEET)
    ok("it asks in plain words, and says tomorrow is the last day", "How was your cruise?" in t and "Tomorrow is your last day with us. Please take a minute to leave a review. It helps us a lot, and it carries no name." in t, t)
    ok("a guest who already left one is told they can close it", "Already left one? Thank you. You can close this." in t, t)
    btn = pg.evaluate("(() => { const b = document.querySelector('#dlg [data-act=nudgego]').getBoundingClientRect(); return [document.querySelector('#dlg [data-act=nudgego]').textContent.trim(), Math.round(b.height), Math.round(b.width)]; })()")
    ok("one large button, Leave a review", btn[0] == "Leave a review" and btn[1] >= 48 and btn[2] >= 280, btn)
    ok("one way out: the Close button at the top, no handle that invites a swipe", pg.locator("#dlg .sh-top [data-act=close]").count() == 1 and pg.evaluate("getComputedStyle(document.querySelector('#dlg .sh-top'), '::before').display") == "none")
    ok("nothing runs off the screen", not pg.evaluate(FITS), pg.evaluate(FITS))
    ok("the 'get the app' bar waits: the reminder comes instead of it", not pg.evaluate("document.getElementById('install').classList.contains('on')"))
    foc = pg.evaluate("document.activeElement && document.activeElement.id")
    ok("the question has the focus (a screen reader reads it first)", foc == "dlgTitle", foc)
    pg.screenshot(path=SHOTS + "nudge_sheet.png")
    if AXE:
        pg.add_script_tag(path=AXE); res = pg.evaluate("axe.run(document.querySelector('#dlg'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.length))")
        ok("the sheet passes the accessibility check", res == [], res)
    bar = pg.locator("#dlg .sh-top > span.caps").bounding_box(); x, y = bar["x"] + 20, bar["y"] + bar["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); [pg.mouse.move(x, y + k * 40) for k in range(1, 9)]; pg.mouse.up(); pg.wait_for_timeout(700)
    ok("a swipe down does not close it", pg.evaluate(ASKED))
    pg.mouse.click(195, 30); pg.wait_for_timeout(700); ok("a tap beside it does not close it", pg.evaluate(ASKED))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(700); ok("the back gesture or the Escape key does not close it", pg.evaluate(ASKED))
    ok("it is counted once on the phone", (state(pg) or {}).get("n") == 1, state(pg))
    pg.tap("#dlg [data-act=nudgego]"); pg.wait_for_timeout(1200)
    ok("Leave a review: the sheet closes and the review page opens", not pg.evaluate("document.getElementById('dlg').open") and not pg.locator("#p-feedback").is_hidden() and "How was your cruise?" in pg.inner_text("#p-feedback") and "How are we doing?" not in pg.inner_text("#p-feedback"))
    opts = pg.evaluate("[...document.querySelectorAll('.opts button')].map(b => [b.textContent.trim(), b.getAttribute('aria-pressed')])")
    ok("the review page: The whole cruise is the first choice and already chosen, the others are still there", opts[0] == ["The whole cruise", "true"] and [o[0] for o in opts[1:]] == ["Food and dining", "Stateroom and cleanliness", "Service and crew", "Excursions", "Entertainment", "Something else"] and all(o[1] == "false" for o in opts[1:]), opts)
    ok("the review page fits a phone", pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0); pg.screenshot(path=SHOTS + "nudge_review.png", full_page=True)
    pg.tap(".stars button:nth-child(5)"); pg.tap('[data-act="sendfb"]'); pg.wait_for_timeout(900)
    ok("two taps are enough: stars, then Send (the thank you page is up)", "Thank you" in pg.inner_text("#p-feedback"))
    ok("a rating sent: the phone remembers this cruise has its review", pg.evaluate(f"localStorage.getItem('{REV}')") == "1")
    pg.clock.fast_forward(3 * 3600000); pg.wait_for_timeout(500); pg.clock.fast_forward(61000); pg.wait_for_timeout(400)
    ok("after a review it does not come back, even hours later", not pg.evaluate(ASKED))
    pg.reload(); pg.wait_for_timeout(1300); ok("after a review it does not come back when the app opens again", never(pg))
    c.close()

    # ---------- closed without a review: once a day at most, three times in all ----------
    c, pg = page(at=FIRST); comes(pg); pg.wait_for_timeout(500); pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(700)
    ok("Close works", not pg.evaluate("document.getElementById('dlg').open"))
    pg.clock.fast_forward(3 * 3600000); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(1300)
    ok("three hours later the same evening: not again", never(pg) and (state(pg) or {}).get("n") == 1, state(pg))
    pg.clock.fast_forward(12 * 3600000); pg.wait_for_timeout(300); pg.clock.fast_forward(61000)
    ok("the next day, still no review: once more", until(pg, ASKED, 3000) and (state(pg) or {}).get("n") == 2, state(pg))
    pg.wait_for_timeout(500); pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(700)
    pg.clock.fast_forward(6 * 3600000); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(1300)
    ok("later that day: not again", never(pg))
    pg.clock.fast_forward(18 * 3600000); pg.wait_for_timeout(300); pg.clock.fast_forward(61000)
    ok("the last morning: one last time", until(pg, ASKED, 3000) and (state(pg) or {}).get("n") == 3, state(pg))
    pg.wait_for_timeout(500); pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(700); pg.clock.fast_forward(3600000); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(1300)
    ok("after the third time it stops", never(pg))
    c.close()

    # ---------- the last morning ----------
    c, pg = page(at=LAST)
    ok("a phone not opened last evening is asked on the last morning", comes(pg))
    pg.wait_for_timeout(500); t = pg.evaluate(SHEET)
    ok("...and the words say today is the last day", "Today is your last day with us." in t, t)
    c.close()

    # ---------- the days it does not show ----------
    for at, name in (("2026-12-09T18:05:00Z", "three days before the last day, in the evening"), ("2026-12-08T17:05:00Z", "the middle of the cruise"), ("2026-12-10T10:00:00Z", "the morning two days before the last day")):
        c, pg = page(at=at); ok(f"{name}: no reminder", never(pg)); c.close()
    c, pg = page(at="2026-12-11T10:00:00Z"); ok("the morning of the day before the last: it asks", comes(pg)); c.close()
    # the review page outside the last days is the everyday one
    c, pg = page(at="2026-12-08T10:00:00Z"); pg.tap('#tabs [data-t="feedback"]'); pg.wait_for_timeout(700)
    opts = pg.evaluate("[...document.querySelectorAll('.opts button')].map(b => [b.textContent.trim(), b.getAttribute('aria-pressed')])")
    ok("mid cruise the review page asks How are we doing, with The whole cruise as a choice but nothing chosen", "How are we doing?" in pg.inner_text("#p-feedback") and opts[0][0] == "The whole cruise" and all(o[1] == "false" for o in opts), opts)
    pg.tap(".stars button:nth-child(4)"); pg.tap('.opts button >> nth=1'); pg.tap('[data-act="sendfb"]'); pg.wait_for_timeout(900)
    ok("a rating sent mid cruise does not count as the review of the cruise", pg.evaluate(f"localStorage.getItem('{REV}')") is None)
    c.close()

    # ---------- where it never shows ----------
    c, pg = page(before=store([(RECO, "1")])); ok("a phone that only answered 'would you recommend' earlier is still asked", comes(pg)); c.close()
    c, pg = page(before=store([(REV, "1")])); ok("a phone that left its review in these last days is not asked", never(pg)); c.close()
    c, pg = page(before=store([("tc-team", "1")])); ok("a phone of the team is not asked", never(pg)); c.close()
    c, pg = page(url="/?as=2026-12-07T14:30"); ok("the demo link (the one sent to the CEO) never asks", never(pg)); c.close()
    off = lambda route: route.fulfill(json={**route.fetch().json(), "nudge": 0})
    c, pg = page(routes=[("**/api/program", off)]); ok("the server can switch it off for every phone at once", never(pg) and state(pg) is None); c.close()
    c, pg = page(routes=[("**/api/program", lambda route: route.abort())]); ok("no connection to the ship's server: it waits", never(pg)); c.close()
    c, pg = page(); pg.tap('#tabs [data-t="feedback"]'); pg.wait_for_timeout(600); pg.clock.fast_forward(4000); pg.wait_for_timeout(600)
    ok("a guest already on the review page is not interrupted", not pg.evaluate(ASKED)); c.close()
    c, pg = page(); pg.tap("#dayBody .row"); pg.wait_for_timeout(800); held = pg.evaluate(SHEET); pg.clock.fast_forward(4000); pg.wait_for_timeout(500)
    ok("a sheet the guest opened stays: the reminder waits", pg.evaluate("document.getElementById('dlg').open") and not pg.evaluate(ASKED) and pg.evaluate(SHEET) == held)
    pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(700); pg.clock.fast_forward(61000)
    ok("when that sheet is closed, it comes at the next look", until(pg, ASKED, 3000)); c.close()
    # every other sheet still closes with a tap beside it
    c, pg = page(before=store([(REV, "1")])); pg.tap("#dayBody .row"); pg.wait_for_timeout(800); pg.mouse.click(195, 30); pg.wait_for_timeout(700)
    ok("other sheets: a tap beside them still closes them", not pg.evaluate("document.getElementById('dlg').open")); c.close()

    # ---------- small phones and larger text ----------
    for w, h in ((320, 640), (360, 740), (412, 915)):
        c, pg = page(w, h); comes(pg); pg.wait_for_timeout(600)
        ok(f"{w} px wide: nothing off the screen, the button is fully visible", not pg.evaluate(FITS) and pg.evaluate("(() => { const r = document.querySelector('#dlg [data-act=nudgego]').getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; })()"), pg.evaluate(FITS))
        if w == 320: pg.screenshot(path=SHOTS + "nudge_320.png")
        c.close()
    c, pg = page(before=store([(f"{K}-big", "1")])); comes(pg); pg.wait_for_timeout(600)
    ok("larger text: nothing off the screen", pg.evaluate("document.documentElement.hasAttribute('data-big')") and not pg.evaluate(FITS), pg.evaluate(FITS))
    c.close()
    c, pg = page(1366, 900); comes(pg); pg.wait_for_timeout(600); ok("a laptop: it shows and fits", not pg.evaluate(FITS)); pg.screenshot(path=SHOTS + "nudge_laptop.png"); c.close()

    ok("no errors on any page", errs == [], errs[:5])
    br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
