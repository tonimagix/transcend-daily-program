"""Checks for the steady screen, the three-day view, the city pages, the install pop-up and self-refresh."""
import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))            # the repository
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), "")   # screenshots and downloads land here
os.makedirs(SHOTS, exist_ok=True)
import sys, json, os
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; SH = SHOTS
ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:300]) if (extra != "" and not cond) else ""))
def reloaded(pg): booted(pg, "window.__old === undefined")
def booted(pg, cond="!document.documentElement.classList.contains('boot')"):
    """The app forbids eval, which wait_for_function needs when the answer is not yes at once. So this asks in a loop."""
    for _ in range(300):
        try:
            if pg.evaluate(cond): return
        except Exception: pass
        pg.wait_for_timeout(50)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w=390, h=844, at="2026-12-08T09:05:00Z", init=None, **kw):       # a day in the middle of the sailing, unless a check names another
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", **kw)
        if init: c.add_init_script(init)
        pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
        if at: pg.clock.install(time=at)
        return c, pg
    def load(pg, path="/"):
        pg.goto(B + path); booted(pg); pg.wait_for_timeout(700)
    strip = "[...document.querySelectorAll('#track .day')].map(b => b.querySelector('.caps').textContent.trim() + ' ' + b.querySelector('.p').textContent.trim())"

    # ---------- three days for guests ----------
    c, pg = page(has_touch=True, is_mobile=True, at="2026-12-08T09:05:00Z"); load(pg)            # Tue Dec 8, 10:05 ship time
    s = pg.evaluate(strip); ok("mid sailing: guests see yesterday, today, tomorrow and nothing else", s == ["Yesterday Wertheim", "Today Würzburg", "Tomorrow Kitzingen"], s)
    ok("mid sailing: today is selected and marked", "Today in" in pg.inner_text("#dayTitle") and pg.evaluate("document.querySelector('#track .day.today').getAttribute('aria-selected')") == "true")
    ok("launch: page shown, first photo in place", pg.evaluate("getComputedStyle(document.getElementById('view')).opacity") == "1" and pg.evaluate("(() => { const i = document.querySelector('#stack img'); return !!i && i.complete && i.naturalWidth > 0; })()"))
    pg.screenshot(path=SH + "three-days.png")
    for n in (1, 3, 2, 3): pg.tap(f"#track .day:nth-child({n})")
    pg.wait_for_timeout(900)
    t = pg.inner_text("#dayTitle"); ok("days: quick taps land on the last one, fully visible", "Tomorrow in" in t and "Kitzingen" in t and pg.evaluate("getComputedStyle(document.getElementById('dayBody')).opacity") == "1" and pg.evaluate("document.querySelectorAll('#stack > *').length") == 1, t)
    ok("day without a photo: brand image in place", pg.evaluate("document.querySelectorAll('#stack > .brand').length") == 1)
    # swipe further forward must not reach day 6
    box = pg.evaluate("(() => { const r = document.getElementById('dayBody').getBoundingClientRect(); return [r.left + 300, r.top + 60]; })()")
    pg.evaluate("""([x, y]) => { const v = document.getElementById('view'); const mk = (type, cx) => { const t = new Touch({identifier: 1, target: v, clientX: cx, clientY: y}); v.dispatchEvent(new TouchEvent(type, {bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t]})); }; mk('touchstart', x); mk('touchmove', x - 160); mk('touchend', x - 160); }""", box)
    pg.wait_for_timeout(700); ok("swipe past tomorrow goes nowhere", "Kitzingen" in pg.inner_text("#dayTitle"), pg.inner_text("#dayTitle"))
    pg.tap('#tabs [data-t="route"]'); pg.tap('#tabs [data-t="program"]'); pg.wait_for_timeout(500)
    ok("sections: two quick taps land on the last one", pg.evaluate("!document.getElementById('p-program').hidden && document.getElementById('p-route').hidden"))
    # ---------- itinerary and city pages ----------
    pg.evaluate("scrollTo(0, 500)"); pg.wait_for_timeout(100); pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(500)
    ok("itinerary: opens at its top, all 8 ports listed", pg.evaluate("scrollY") == 0 and pg.locator("#p-route .stop").count() == 8)
    bad = []
    for i in range(8):
        pg.tap(f"#p-route .stop >> nth={i}"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(450)
        name = pg.inner_text("#dlg h2"); facts = pg.locator("#dlg .know li").count(); sights = pg.locator("#dlg .feat li").count(); lead = pg.locator("#dlg .lede").count()
        if not (facts >= 4 and sights >= 4 and lead == 1): bad.append((name, facts, sights))
        if i == 3: pg.screenshot(path=SH + "city-wurzburg.png")
        if i == 4: pg.screenshot(path=SH + "city-kitzingen.png")
        pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(500)
    ok("city pages: every port has a lead, 4 or more facts and 4 or more sights", not bad, bad)
    ok("city pages: the itinerary no longer jumps to the program", pg.evaluate("!document.getElementById('p-route').hidden"))
    # feedback in progress survives a new program arriving
    pg.tap("#askBtn"); pg.wait_for_timeout(400); pg.tap('#dlg .stars button:nth-child(4)'); pg.fill("#fbText", "Lovely evening")
    pg.evaluate("(() => { const p2 = TC.clone(TC.program); p2.rev = Date.now(); p2.days[3].note = 'Changed by the team'; TC.setProgram(p2); })()"); pg.wait_for_timeout(200)
    ok("a new program arriving keeps a rating that is being written", pg.evaluate("document.querySelectorAll('#dlg .stars button.on').length") == 4 and pg.input_value("#fbText") == "Lovely evening")
    pg.fill("#fbText", ""); pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(500); pg.tap('#tabs [data-t="program"]'); pg.wait_for_timeout(400); pg.tap("#track .day:nth-child(2)"); pg.wait_for_timeout(800)
    ok("a new program arriving shows on the page", "Changed by the team" in pg.inner_text("#glance"))
    c.close()

    # ---------- a cruise shows only between its start and its end. Outside of that: the welcome page, nothing of the cruise ----------
    B4, AF = "Before sailing", "After sailing"; rq = p.request.new_context()
    server_at = lambda at: rq.get(B + "/__clock?at=" + at)          # the server and the phone stand at the same moment, as they do on board
    # This cruise is open for guests before its start (early in its file): before its first day the page says when it begins.
    for label, at, want, head in (("day before the cruise", "2026-12-04T09:00:00Z", [f"Yesterday {B4}", f"Today {B4}", "Tomorrow Frankfurt"], "Your cruise begins tomorrow"),
                                  ("a week before", "2026-11-28T09:00:00Z", [f"Yesterday {B4}", f"Today {B4}", f"Tomorrow {B4}"], "Your cruise begins in 7 days"),
                                  ("first day, half an hour before the cruise starts", "2026-12-05T10:30:00Z", [f"Yesterday {B4}", "Today Frankfurt", "Tomorrow Aschaffenburg"], "Today in Frankfurt"),
                                  ("first day", "2026-12-05T13:00:00Z", [f"Yesterday {B4}", "Today Frankfurt", "Tomorrow Aschaffenburg"], "Today in Frankfurt"),
                                  ("last day", "2026-12-12T08:00:00Z", ["Yesterday Erlangen", "Today Nürnberg", f"Tomorrow {AF}"], "Today in Nürnberg"),
                                  ("last day, half an hour after the cruise has ended", "2026-12-12T11:30:00Z", None, "Your daily program will be ready for you when your journey begins."),
                                  ("a week after", "2026-12-20T09:00:00Z", None, "Your daily program will be ready for you when your journey begins.")):
        server_at(at); c, pg = page(has_touch=True, is_mobile=True, at=at); load(pg)
        if want is None:
            body = pg.inner_text("#app"); pg.screenshot(path=SH + "welcome-" + label.split(",")[0].replace(" ", "-") + ".png")
            ok(f"{label}: the welcome page, and when the daily program opens", " ".join(pg.inner_text(".closedpg h1").split()) == "Welcome on board" and " ".join(pg.inner_text(".closedpg p").split()) == head, pg.inner_text(".closedpg"))
            ok(f"{label}: no day, no event, no port and no cruise name on the page", pg.locator("#track, #dayBody, .row, .nowband").count() == 0 and not any(w in body for w in ("Frankfurt", "Nürnberg", "Wertheim", "Christmas", "Magic")), body[:300])
            ok(f"{label}: no way to the itinerary, the feedback page or any other page", pg.evaluate("getComputedStyle(document.querySelector('#tabs')).display") == "none" and pg.evaluate("['route','feedback','health'].every(k => document.getElementById('p-' + k).hidden)"))
            pg.goto(B + "/#route"); pg.wait_for_timeout(900)
            ok(f"{label}: an old link to the itinerary lands on the welcome page too", pg.locator(".closedpg").count() == 1 and pg.evaluate("document.getElementById('p-route').hidden"))
            ok(f"{label}: the legal pages are still there", pg.locator("footer.legal button").count() == 3)
        else:
            s = pg.evaluate(strip); h1 = " ".join(pg.inner_text("#dayTitle h1").split())
            ok(f"{label}: yesterday, today and tomorrow are there, today is open", s == want and h1 == head and pg.evaluate("document.querySelector('#track .day.today').getAttribute('aria-selected')") == "true", [s, h1])
        if label == "last day":
            pg.tap("#track .day:nth-child(3)"); pg.wait_for_timeout(900); b = pg.inner_text("#dayBody")
            ok("last day: tomorrow says when the cruise ends and asks for feedback", "Your cruise ends Saturday, December 12 in Nürnberg." in b and "LEAVE YOUR REVIEW" in b.upper() and "SEE TODAY'S PROGRAM" in b.upper())
        c.close()
    server_at("2026-12-08T09:00:00%2B01:00")

    # ---------- motion: things arrive, then everything stands still and is fully there ----------
    moving = "document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations !== Infinity && a.playState === 'running').length"
    faded = "[...document.querySelectorAll('#view section:not([hidden]) *')].filter(e => e.offsetParent && (getComputedStyle(e).opacity !== '1' || !['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(getComputedStyle(e).transform)) && !e.closest('#stack') && !e.matches('.ind, .prog i, .vh, .chev, .btn small, .gone img')).map(e => e.className || e.tagName).slice(0, 4)"
    c, pg = page(has_touch=True, is_mobile=True); pg.goto(B + "/"); booted(pg)
    started = pg.evaluate(moving); pg.wait_for_timeout(1500)
    ok("launch: the first screen arrives in motion, then stands still, fully there", started > 0 and pg.evaluate(moving) == 0 and not pg.evaluate(faded), [started, pg.evaluate(moving), pg.evaluate(faded)])
    for tab in ("route", "health", "program"):
        pg.tap(f'#tabs [data-t="{tab}"]'); pg.wait_for_timeout(60); started = pg.evaluate(moving); pg.wait_for_timeout(1300)
        ok(f"{tab}: the page arrives in motion, then stands still, fully there", started > 0 and pg.evaluate(moving) == 0 and not pg.evaluate(faded), [started, pg.evaluate(moving), pg.evaluate(faded)])
    pg.tap("#track .day:nth-child(3)"); pg.wait_for_timeout(260); started = pg.evaluate(moving); pg.wait_for_timeout(1300)
    ok("day change: the new day arrives in motion, then stands still, fully there", started > 0 and pg.evaluate(moving) == 0 and not pg.evaluate(faded), [started, pg.evaluate(moving), pg.evaluate(faded)])
    pg.tap("#dayBody .row"); pg.wait_for_selector("#dlg[open]"); pg.wait_for_timeout(1200)
    ok("sheet: open, still and fully there", pg.evaluate("[...document.querySelectorAll('#dlg .sh > *')].every(e => getComputedStyle(e).opacity === '1')") and pg.evaluate("getComputedStyle(document.getElementById('dlg')).transform") in ("none", "matrix(1, 0, 0, 1, 0, 0)"))
    pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(420); ok("sheet: closed within half a second", pg.evaluate("!document.getElementById('dlg').open"))
    c.close()
    c, pg = page(has_touch=True, is_mobile=True, reduced_motion="reduce"); load(pg); pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(40)
    ok("less motion asked for: nothing moves", pg.evaluate("document.getAnimations().length") == 0 and pg.evaluate("!document.getElementById('p-route').hidden"))
    c.close()

    # ---------- ship time, not phone time ----------
    c, pg = page(has_touch=True, is_mobile=True, at="2026-12-07T02:30:00Z", timezone_id="America/New_York"); load(pg)     # New York: Dec 6, 9:30 PM. Ship: Dec 7, 3:30 AM
    ok("a phone still on New York time shows the ship's day", pg.evaluate("document.querySelector('#track .day.today .p').textContent") == "Wertheim" and pg.evaluate("TC.ship().h") == 3, pg.evaluate(strip))
    c.close()
    # ---------- presentation preview: team devices only ----------
    c, pg = page(has_touch=True, is_mobile=True); load(pg, "/?as=2026-12-06T10:00")
    ok("?as= is ignored on a guest phone, unless the sailing file lists that moment", pg.evaluate(strip) != ["Yesterday Frankfurt", "Today Aschaffenburg", "Tomorrow Wertheim"] and pg.locator(".aschip").count() == 0, pg.evaluate(strip))
    c.close()
    # the one moment the sailing file lists: a link that can be sent to anyone, to show the app in the middle of the sailing
    c, pg = page(has_touch=True, is_mobile=True); sent = []; pg.on("request", lambda r: sent.append(r.url) if "/api/track" in r.url else None); load(pg, "/?as=2026-12-07T14:30")
    ok("the listed moment shows on any phone: that day, the Happening now band, and a label saying it is a preview", pg.evaluate(strip) == ["Yesterday Aschaffenburg", "Today Wertheim", "Tomorrow Würzburg"] and pg.locator(".nowband").count() == 1 and pg.locator(".aschip").count() == 1, pg.evaluate(strip))
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(400); pg.tap('#tabs [data-t="program"]'); pg.clock.fast_forward(15000); pg.wait_for_timeout(500)
    ok("the listed moment: nothing is counted in Insights", not sent, sent)
    c.close()
    c, pg = page(has_touch=True, is_mobile=True, init="try { localStorage.setItem('tc-team', '1'); } catch(e){}"); load(pg, "/?as=2026-12-07T14:30")
    ok("?as= shows that moment on a team device", pg.evaluate(strip) == ["Yesterday Aschaffenburg", "Today Wertheim", "Tomorrow Würzburg"] and pg.locator(".nowband").count() == 1 and pg.locator(".aschip").count() == 1, pg.evaluate(strip))
    icons = pg.evaluate("Promise.all([...document.querySelectorAll('link[rel=icon]')].map(l => new Promise(r => { const im = new Image(); im.onload = () => r(im.naturalWidth); im.onerror = () => r(0); im.src = l.href; })))")
    ok("the browser tab shows the app icon, the same as on the home screen", len(icons) == 3 and all(n > 0 for n in icons), icons)
    pg.screenshot(path=SH + "preview.png"); c.close()

    # ---------- sailing day: the clock moves on ----------
    c, pg = page(has_touch=True, is_mobile=True, at="2026-12-06T09:05:00Z"); load(pg)
    ok("sailing day: the now block is there", pg.locator(".nowband").count() == 1)
    pg.evaluate("document.querySelector('.nowband').__same = 1")
    if pg.locator('[data-act="earlier"]').count(): pg.tap('[data-act="earlier"]')
    before = pg.inner_text(".nowband"); pg.clock.fast_forward(180000); pg.wait_for_timeout(300); after = pg.inner_text(".nowband")
    ok("sailing day: three minutes later the countdown moved on, block not rebuilt", before != after and pg.evaluate("document.querySelector('.nowband').__same") == 1, before)
    pg.clock.fast_forward(17 * 3600 * 1000); pg.wait_for_timeout(500)
    ok("next morning: the three days moved on by themselves", pg.evaluate(strip) == ["Yesterday Aschaffenburg", "Today Wertheim", "Tomorrow Würzburg"] and "Today in" in pg.inner_text("#dayTitle"), pg.evaluate(strip))
    c.close()

    # ---------- reduced motion, and a phone that cannot dissolve ----------
    for label, kw, init in (("reduced motion", {"reduced_motion": "reduce"}, None), ("older phone", {}, "try { delete Document.prototype.startViewTransition; } catch(e){}")):
        c, pg = page(has_touch=True, is_mobile=True, at="2026-12-08T09:05:00Z", init=init, **kw); load(pg)
        pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(250); a = pg.evaluate("!document.getElementById('p-route').hidden")
        pg.tap('#tabs [data-t="program"]'); pg.wait_for_timeout(250); pg.tap("#track .day:nth-child(1)"); pg.wait_for_timeout(700)
        ok(f"{label}: sections and days work", a and "Wertheim" in pg.inner_text("#dayTitle") and pg.evaluate("getComputedStyle(document.getElementById('dayBody')).opacity") == "1")
        c.close()

    # ---------- install pop-up ----------
    c, pg = page(has_touch=True, is_mobile=True, user_agent=ANDROID); load(pg); pg.wait_for_timeout(2200)
    ok("install: pop-up shows on a phone that has not installed", pg.evaluate("document.getElementById('install').classList.contains('on')"))
    pg.screenshot(path=SH + "install.png")
    pg.tap("#install [data-act=install]"); pg.wait_for_selector("#dlg[open] [data-act=instdone]"); pg.wait_for_timeout(500); pg.screenshot(path=SH + "install-steps.png")
    pg.tap("#dlg [data-act=instdone]"); pg.wait_for_timeout(900)
    ok("install: 'Done, it is on my phone' closes sheet and pop-up", pg.evaluate("!document.getElementById('dlg').open && !document.getElementById('install').classList.contains('on')"))
    load(pg); pg.wait_for_timeout(2200); ok("install: pop-up stays away on the next visit", pg.evaluate("document.getElementById('install').hidden"))
    c.close()
    c, pg = page(has_touch=True, is_mobile=True, user_agent=ANDROID); load(pg, "/?app=1"); pg.wait_for_timeout(2200)
    ok("install: opened from the home screen icon, no pop-up", pg.evaluate("document.getElementById('install').hidden") and pg.locator("#dayBody .row").count() > 3)
    load(pg, "/"); pg.wait_for_timeout(2200); ok("install: and none in the browser afterwards", pg.evaluate("document.getElementById('install').hidden"))
    c.close()
    c, pg = page(has_touch=True, is_mobile=True, user_agent=ANDROID); load(pg); pg.wait_for_timeout(2000)
    pg.evaluate("window.dispatchEvent(new Event('appinstalled'))"); pg.wait_for_timeout(900); load(pg); pg.wait_for_timeout(2200)
    ok("install: the phone reports the install, pop-up gone for good", pg.evaluate("document.getElementById('install').hidden"))
    c.close()

    # ---------- a newer version: open apps refresh themselves ----------
    c, pg = page(has_touch=True, is_mobile=True); load(pg)
    pg.evaluate("window.__old = 1; TC.seen('build-a')"); pg.tap("#dayBody .row"); pg.wait_for_selector("#dlg[open]"); pg.evaluate("TC.seen('build-b')"); pg.wait_for_timeout(500)
    ok("new version: no refresh while a sheet is open", pg.evaluate("window.__old") == 1)
    pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(600); pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    reloaded(pg); booted(pg)
    ok("new version: the app refreshes itself at a quiet moment", True)
    pg.evaluate("window.__old = 2; TC.seen('build-b'); TC.seen('build-b')"); pg.wait_for_timeout(500); ok("new version: same version again, no refresh", pg.evaluate("window.__old") == 2)
    c.close()

    # ---------- team link, sign in, workspace ----------
    c, pg = page(1366, 768)
    need = pg.request.get(B + "/api/setup").json().get("needed")
    if need: pg.request.post(B + "/api/setup", headers={"x-tc": "1", "origin": B, "content-type": "application/json"}, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"})); pg.request.post(B + "/api/logout", headers={"x-tc": "1", "origin": B}); c.clear_cookies()
    pg.goto(B + "/#crew"); pg.wait_for_selector("#liEmail", timeout=8000); pg.wait_for_timeout(600)
    ok("team link, signed out: sign in sheet opens, guest app behind it", pg.evaluate("!document.documentElement.classList.contains('boot-team')") and pg.locator("#dayBody .row").count() > 3)
    pg.fill("#liEmail", EMAIL); pg.fill("#liPass", PW); pg.click('[data-act="login"]'); pg.wait_for_selector("body.crewmode", timeout=8000); pg.wait_for_timeout(700)
    ok("sign in: the workspace opens complete, with every day of the sailing", len(pg.inner_text("#cwMain")) > 200 and pg.locator(".cw-days .day").count() == 8 and pg.evaluate("!document.getElementById('dlg').open"))
    pg.evaluate("document.querySelector('#cwNav .ind').__same = 1")
    pg.click('.er [data-f="venue"]'); pg.keyboard.press("End"); pg.keyboard.type(" X1"); pg.wait_for_timeout(250)
    ok("workspace: typing keeps the cursor in the field", pg.evaluate("document.activeElement && document.activeElement.dataset.f") == "venue" and pg.evaluate("document.activeElement.value").endswith(" X1"))
    pg.evaluate("window.__old = 1; TC.seen('w-a'); TC.seen('w-b')"); pg.wait_for_timeout(600); ok("workspace: no refresh while someone is typing", pg.evaluate("window.__old") == 1)
    pg.click('#cwNav [data-s="insights"]'); pg.wait_for_timeout(700)
    ok("insights: city pages section is there", "city pages" in pg.inner_text("#cwMain").lower())
    pg.click('#cwNav [data-s="share"]'); pg.wait_for_timeout(700)
    ok("workspace: the line under the tabs slides, the code is drawn", pg.evaluate("document.querySelector('#cwNav .ind').__same") == 1 and pg.locator("#shQr svg").count() == 1)
    pg.wait_for_timeout(1600); pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    reloaded(pg); pg.wait_for_selector("body.crewmode", timeout=8000); pg.wait_for_timeout(500)
    ok("workspace: refreshes itself once the change is saved, and comes back signed in", len(pg.inner_text("#cwMain")) > 200)
    pg.click('[data-c="exit"]'); pg.wait_for_timeout(800)
    ok("guest app button: back in the guest app, at the top", pg.evaluate("!document.body.classList.contains('crewmode') && scrollY === 0") and pg.locator("#dayBody .row").count() > 3)
    c.close()
    # ---------- the preview without a server (opened as a file) ----------
    c, pg = page(1366, 768); pg.goto("file://" + os.path.join(ROOT, "site", "index.html") + "#crew"); pg.wait_for_selector("#pin", timeout=8000)
    pg.fill("#pin", "3030"); pg.click('[data-act="signin"]'); pg.wait_for_selector("body.crewmode", timeout=8000); pg.wait_for_timeout(500)
    ok("preview without a server: demo PIN opens the workspace", len(pg.inner_text("#cwMain")) > 200)
    c.close()
    print("page errors:", errs); ok("no script errors anywhere", not errs, errs[:3])
    br.close()
print("\nALL PASS" if ok_all else "\nSOME FAILED"); sys.exit(0 if ok_all else 1)
