"""The weather of each day: where it stands, what it says, and that the screen never shows weather that is not true:
no old forecast, no forecast made for another port or another cruise, and nothing at all when the weather service is away."""
import os, sys, json, re, tempfile, urllib.request
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get("TC_AXE") or ""
B = "http://localhost:8765"; ok_all = True
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
get = lambda u: json.load(urllib.request.urlopen(B + u))
F = lambda c: int(c * 9 / 5 + 32 + 0.5) if c * 9 / 5 + 32 >= 0 else -int(-(c * 9 / 5 + 32) + 0.5)      # rounded the way the page rounds
C = lambda c: (int(c + 0.5) if c >= 0 else -int(-c + 0.5)) or 0
def ampm(t): h, m = map(int, t.split(":")); return f"{h % 12 or 12}:{m:02d} {'AM' if h < 12 else 'PM'}"
READ = """(() => { const w = document.querySelector(SEL); if (!w) return null; const t = e => e ? e.textContent.replace(/\\s+/g, ' ').trim() : '';
  return {cells: [...w.querySelectorAll('dl.facts > div')].map(d => [t(d.querySelector('dt')), d.querySelector('dd').childNodes[0].textContent.trim(), t(d.querySelector('dd small'))]),
    say: t(w.querySelector('.wx-say')), bold: t(w.querySelector('.wx-say b')), sun: t(w.querySelector('.wx-sun')), by: t(w.querySelector('.wx-by'))}; })()"""
def want(w, credit):
    return {"cells": [["High", f"{F(w['hi'])}°F", f"{C(w['hi'])}°C"], ["Low", f"{F(w['lo'])}°F", f"{C(w['lo'])}°C"], ["Feels like", f"{F(w['feel'])}°F", f"{C(w['feel'])}°C"]],
            "say": f"{w['say']}. {w['tip']}", "bold": w["say"] + ".", "sun": f"Sunrise {ampm(w['rise'])}, sunset {ampm(w['set'])}.", "by": credit}
FITS = """(() => { const bad = []; for (const e of document.querySelectorAll(SEL + ', ' + SEL + ' *')) { const r = e.getBoundingClientRect(); if (!r.width) continue;
  if (r.right > innerWidth + 0.5 || r.left < -0.5 || e.scrollWidth > e.clientWidth + 1) bad.push(e.className + ' ' + e.textContent.slice(0, 24)); } return bad; })()"""

get("/__wx?mode=on")
wx = get("/api/weather"); days = wx["days"]; credit = wx["credit"]
ok("the server has a forecast for today and every day ahead of the cruise that is running", wx["sid"] == "2026-12-05-magic" and list(days) == ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"], list(days))

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w, h, mob, at="2026-12-08T09:05:00Z", url="/", routes=None, storage=None):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=mob, is_mobile=mob, timezone_id="Europe/Berlin", storage_state=storage); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
        for pat, fn in (routes or []): pg.route(pat, fn)
        pg.clock.install(time=at); pg.goto(B + url); pg.wait_for_timeout(1700); return c, pg
    def until(pg, js, ms=6000):
        for _ in range(ms // 100):
            if pg.evaluate(js): return True
            pg.wait_for_timeout(100)
        return False

    # ---------- the phone ----------
    c, pg = page(390, 844, True); tap = pg.tap
    t = pg.evaluate(READ.replace("SEL", "'#glance .wx'"))
    ok("today: high, low and how it feels, Fahrenheit first and Celsius beside it, as the server worked them out", t and t["cells"] == want(days["2026-12-08"], credit)["cells"], t)
    ok("today: the day in a few words, in bold, then what to wear", t and t["say"] == want(days["2026-12-08"], credit)["say"] and t["bold"] == days["2026-12-08"]["say"] + ".", t)
    ok("today: sunrise and sunset in American time", t and t["sun"] == want(days["2026-12-08"], credit)["sun"] and re.fullmatch(r"Sunrise \d{1,2}:\d\d AM, sunset \d{1,2}:\d\d PM\.", t["sun"]), t)
    ok("today: the line under it names where the forecast comes from", t and t["by"] == "Forecast data: Deutscher Wetterdienst", t)
    order = pg.evaluate("""(() => { const g = document.getElementById('glance'), f = g.querySelector(':scope > dl.facts'), w = g.querySelector('.wx'), n = g.querySelector('.note'), r = e => e.getBoundingClientRect();
      return {one: g.querySelectorAll('.wx').length, after: r(f).bottom <= r(w).top + 1, before: r(w).bottom <= r(n).top + 1, lineUp: Math.abs(r(f).left - r(w).left) < 1 && Math.abs(r(f).right - r(w).right) < 1,
        sameType: getComputedStyle(f.querySelector('dd')).fontSize === getComputedStyle(w.querySelector('dd')).fontSize && getComputedStyle(f.querySelector('dt')).fontSize === getComputedStyle(w.querySelector('dt')).fontSize}; })()""")
    ok("today: it stands once, between the times of the port and the note, in line with them and in the same type", order == {"one": 1, "after": True, "before": True, "lineUp": True, "sameType": True}, order)
    ok("today: nothing of it runs off the screen", not pg.evaluate(FITS.replace("SEL", "'#glance .wx'")), pg.evaluate(FITS.replace("SEL", "'#glance .wx'")))
    read = pg.evaluate("""(() => { const px = e => parseFloat(getComputedStyle(e).fontSize), w = document.querySelector('#glance .wx'); return {say: px(w.querySelector('.wx-say')), small: px(w.querySelector('dd small')), sun: px(w.querySelector('.wx-sun')), by: px(w.querySelector('.wx-by'))}; })()""")
    ok("today: the words are large enough for older eyes (the credit line may be small)", read["say"] >= 16 and read["small"] >= 15 and read["sun"] >= 15 and read["by"] >= 12, read)
    pg.screenshot(path=SHOTS + "weather_today.png")
    if AXE:
        pg.add_script_tag(path=AXE); res = pg.evaluate("axe.run(document.querySelector('#glance'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.length))")
        ok("today: the block passes the accessibility check (contrast, names, structure)", res == [], res)
    tap("#days .day:nth-child(3)"); pg.wait_for_timeout(900)
    t = pg.evaluate(READ.replace("SEL", "'#glance .wx'"))
    ok("tomorrow has its own forecast", t == want(days["2026-12-09"], credit), t)
    tap("#days .day:nth-child(1)"); pg.wait_for_timeout(900)
    ok("yesterday has none: a forecast is for the days ahead", pg.locator("#glance .wx").count() == 0 and pg.locator("#glance dl.facts").count() == 1)
    tap("#days .day:nth-child(2)"); pg.wait_for_timeout(700)
    # the itinerary
    tap('#tabs [data-t="route"]'); pg.wait_for_timeout(900)
    lines = pg.evaluate("[...document.querySelectorAll('#p-route .stop')].map(s => { const l = s.querySelector('.wxl'); return l ? l.textContent : ''; })")
    exp = ["", "", ""] + [f"{F(d['hi'])}°F / {C(d['hi'])}°C, {d['say'].lower()}" for d in days.values()]
    ok("itinerary: every port from today on carries one short line, the ports behind us carry none", lines == exp, lines)
    ok("itinerary: nothing runs off the screen", pg.evaluate("[...document.querySelectorAll('#p-route .stop, #p-route .stop *')].every(e => e.getBoundingClientRect().right <= innerWidth + 0.5)"))
    pg.screenshot(path=SHOTS + "weather_itinerary.png")
    tap("#p-route li:nth-child(6) .stop"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(900)
    t = pg.evaluate(READ.replace("SEL", "'#dlg .wx'"))
    ok("city page: the forecast of that day in that port", t == want(days["2026-12-10"], credit) and pg.inner_text("#dlg h2") == "Bamberg", t)
    ok("city page: it fits", not pg.evaluate(FITS.replace("SEL", "'#dlg .wx'")) and pg.evaluate("(() => { const d = document.getElementById('dlg'); return d.scrollWidth <= d.clientWidth; })()"))
    pg.evaluate("document.querySelector('#dlg .wx').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(300); pg.screenshot(path=SHOTS + "weather_city.png")
    tap('#dlg [data-act="close"]'); pg.wait_for_timeout(700)
    tap("#p-route li:nth-child(2) .stop"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(900)
    ok("city page of a port behind us: no forecast", pg.locator("#dlg .wx").count() == 0 and pg.inner_text("#dlg h2") == "Aschaffenburg")
    tap('#dlg [data-act="close"]'); pg.wait_for_timeout(600); tap('#tabs [data-t="program"]'); pg.wait_for_timeout(700)
    # larger text
    tap(".bar button"); pg.wait_for_timeout(600)
    big = pg.evaluate("""(() => { const w = document.querySelector('#glance .wx'), rows = [...w.querySelectorAll('dl.facts > div')].map(d => d.getBoundingClientRect());
      return {rows: rows.every((r, i) => !i || r.top >= rows[i - 1].bottom - 1), oneLine: [...w.querySelectorAll('dd')].every(d => d.getBoundingClientRect().height < 48)}; })()""")
    ok("larger text: high, low and feels like stand under each other, each on one line", big == {"rows": True, "oneLine": True} and not pg.evaluate(FITS.replace("SEL", "'#glance .wx'")), big)
    pg.screenshot(path=SHOTS + "weather_larger_text.png"); tap(".bar button"); pg.wait_for_timeout(400)
    state = c.storage_state(); c.close()

    # ---------- it is there at once on the next visit, and the phone asks the server seldom ----------
    asks = []
    def slow(route): asks.append(1); route.abort()
    c, pg = page(390, 844, True, routes=[("**/api/weather", slow)], storage=state)
    t = pg.evaluate(READ.replace("SEL", "'#glance .wx'"))
    ok("next visit, weather service and server out of reach: the forecast the phone kept is on screen at once", t == want(days["2026-12-08"], credit), t)
    ok("a forecast that was there from the start does not slide in", pg.evaluate("!document.querySelector('#glance .wx').classList.contains('late')"))
    c.close()
    asks = []
    def count(route): asks.append(1); route.continue_()
    c, pg = page(390, 844, True, routes=[("**/api/weather", count)])
    first = len(asks); pg.clock.fast_forward(10 * 60 * 1000); pg.wait_for_timeout(800); mid = len(asks); pg.clock.fast_forward(11 * 60 * 1000); pg.wait_for_timeout(1200)
    ok("the phone asks for the weather when it opens and then every 20 minutes at most", first == 1 and mid == 1 and len(asks) == 2, [first, mid, len(asks)])
    c.close()

    # ---------- answers the page must not trust ----------
    def answer(body, status=200): return lambda route: route.fulfill(status=status, content_type="application/json", body=json.dumps(body))
    good = days["2026-12-08"]
    cases = [("a forecast made for another port", {"sid": wx["sid"], "days": {"2026-12-08": {**good, "p": "Bamberg"}}, "credit": credit}),
             ("a forecast of another cruise", {"sid": "2027-03-01-other", "days": {"2026-12-08": good}, "credit": credit}),
             ("a forecast with a number missing", {"sid": wx["sid"], "days": {"2026-12-08": {**good, "feel": None}}, "credit": credit}),
             ("a forecast without words", {"sid": wx["sid"], "days": {"2026-12-08": {**good, "say": ""}}, "credit": credit}),
             ("no forecast at all", {"sid": "", "at": 0, "days": {}}), ("an answer that is not a forecast", {"error": "x"}), ("a server error", None)]
    for name, body in cases:
        c, pg = page(390, 844, True, routes=[("**/api/weather", answer(body) if body is not None else answer({"error": "down"}, 503))])
        g = pg.evaluate("""(() => { const g = document.getElementById('glance'); return {wx: g.querySelectorAll('.wx').length, facts: g.querySelectorAll(':scope > dl.facts').length, note: g.querySelectorAll('.note').length, title: document.querySelector('#dayTitle h1').textContent}; })()""")
        ok(f"{name}: no weather is shown, and the page is as it was before", g == {"wx": 0, "facts": 1, "note": 1, "title": "Today in Würzburg"}, g)
        c.close()
    evil = {"sid": wx["sid"], "days": {"2026-12-08": {**good, "say": "<img src=x onerror=window.__x=1>Sunny", "tip": "<b>bold</b><script>window.__x=2</script>", "rise": "8:05<i>", "set": "25:99"}}, "credit": "<a href=//x>credit</a>"}
    c, pg = page(390, 844, True, routes=[("**/api/weather", answer(evil))])
    safe = pg.evaluate("""(() => { const w = document.querySelector('#glance .wx'); return {tags: w.querySelectorAll('img, script, a, i').length, bolds: w.querySelectorAll('b').length, ran: window.__x || 0, say: w.querySelector('.wx-say').textContent, sun: w.querySelectorAll('.wx-sun').length}; })()""")
    ok("words from outside are shown as plain text, never as code, and a time that is not a time is left out", safe["tags"] == 0 and safe["bolds"] == 1 and safe["ran"] == 0 and "<img" in safe["say"] and safe["sun"] == 0, safe)
    c.close()

    # ---------- the forecast arrives late, grows old, and is gone when no cruise runs ----------
    state2 = {"n": 0}
    def late(route):
        state2["n"] += 1
        if state2["n"] == 1: route.fulfill(status=200, content_type="application/json", body=json.dumps({"sid": wx["sid"], "at": 0, "days": {}, "credit": credit}))
        else: route.continue_()
    c, pg = page(390, 844, True, routes=[("**/api/weather", late)])
    y0 = pg.evaluate("document.querySelector('#glance .note').getBoundingClientRect().top")
    ok("the weather service has nothing yet: the page shows no weather", pg.locator("#glance .wx").count() == 0)
    pg.evaluate("window.__seen = []; new MutationObserver(() => { const w = document.querySelector('#glance .wx'); if (w) window.__seen.push(w.className); }).observe(document.getElementById('glance'), {childList: true, subtree: true})")
    pg.clock.fast_forward(21 * 60 * 1000)
    ok("21 minutes later the forecast is there, without reloading", until(pg, "!!document.querySelector('#glance .wx')"), state2)
    pg.wait_for_timeout(900)
    moved = pg.evaluate("({cls: window.__seen[0] || '', top: scrollY, note: document.querySelector('#glance .note').getBoundingClientRect().top})")
    ok("it opens gently (the lines below glide down), and the guest is not moved to another part of the page", "late" in moved["cls"] and moved["top"] == 0 and moved["note"] > y0 + 100, moved)
    ok("what it shows is today's forecast", pg.evaluate(READ.replace("SEL", "'#glance .wx'")) == want(days["2026-12-08"], credit))
    # no connection for 19 hours: the forecast on the phone is too old to show
    c.set_offline(True); pg.clock.fast_forward(19 * 3600 * 1000); pg.wait_for_timeout(1500)
    gone = until(pg, "!document.querySelector('#glance .wx')", 4000)
    ok("19 hours without a connection: the old forecast is taken off the screen, the program stays", gone and pg.evaluate("document.querySelector('#dayTitle h1').textContent") == "Today in Kitzingen" and pg.locator("#dayBody ol li").count() > 5, pg.evaluate("document.querySelector('#dayTitle h1').textContent"))
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(800)
    ok("and the itinerary carries no old weather either", pg.locator("#p-route .wxl").count() == 0)
    c.set_offline(False); c.close()
    # the day after the cruise: guests see the welcome page, and no weather is asked for or shown
    get("/__clock?at=2026-12-13T09:00:00%2B01:00")
    after = get("/api/weather")
    c, pg = page(390, 844, True, at="2026-12-13T08:05:00Z")
    ok("no cruise is running: the server tells no weather and the welcome page shows none", after == {"sid": "", "at": 0, "days": {}} and pg.locator(".closedpg").count() == 1 and pg.locator(".wx, .wxl").count() == 0, after)
    c.close(); get("/__clock?at=2026-12-08T09:00:00%2B01:00")

    # ---------- a small phone with larger text, and a laptop ----------
    c, pg = page(320, 640, True); tap = pg.tap
    ok("320 wide: the three numbers stand in one line and nothing runs off", not pg.evaluate(FITS.replace("SEL", "'#glance .wx'")) and pg.evaluate("(() => { const d = [...document.querySelectorAll('#glance .wx dd')].map(e => Math.round(e.getBoundingClientRect().top)); return d.every(y => y === d[0]); })()"), pg.evaluate(FITS.replace("SEL", "'#glance .wx'")))
    ok("320 wide: the page itself is not wider than the screen", pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    tap(".bar button"); pg.wait_for_timeout(600)
    ok("320 wide, larger text: it still fits", not pg.evaluate(FITS.replace("SEL", "'#glance .wx'")) and pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), pg.evaluate(FITS.replace("SEL", "'#glance .wx'")))
    tap('#tabs [data-t="route"]'); pg.wait_for_timeout(800)
    ok("320 wide, larger text: the itinerary lines fit", pg.evaluate("[...document.querySelectorAll('#p-route .wxl')].every(e => e.getBoundingClientRect().right <= innerWidth + 0.5) && document.documentElement.scrollWidth <= innerWidth"))
    c.close()
    c, pg = page(1366, 820, False)
    t = pg.evaluate(READ.replace("SEL", "'#glance .wx'"))
    desk = pg.evaluate("""(() => { const w = document.querySelector('#glance .wx').getBoundingClientRect(), ph = document.querySelector('.photo').getBoundingClientRect(), b = document.getElementById('dayBody').getBoundingClientRect(), dd = document.querySelector('#glance .wx dd');
      return {under: w.top >= ph.bottom - 1 && Math.abs(w.left - ph.left) < 1 && Math.abs(w.right - ph.right) < 1, beside: w.right < b.left, oneLine: dd.getBoundingClientRect().height < 40}; })()""")
    ok("laptop: the forecast stands in the left column under the photo, beside the program, with Celsius on the same line", t == want(days["2026-12-08"], credit) and desk == {"under": True, "beside": True, "oneLine": True}, [desk, t])
    pg.screenshot(path=SHOTS + "weather_laptop.png")
    pg.click('#tabs [data-t="route"]'); pg.wait_for_timeout(900)
    ok("laptop: the itinerary cards carry the line too", pg.locator("#p-route .wxl").count() == 5 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    pg.screenshot(path=SHOTS + "weather_laptop_itinerary.png"); c.close()
    # the link that shows a set moment (the one sent to the CEO) still opens, with or without weather
    c, pg = page(390, 844, True, url="/?as=2026-12-07T14:30")
    ok("the link that shows Monday afternoon still opens on Wertheim", pg.evaluate("document.querySelector('#dayTitle h1').textContent") == "Today in Wertheim" and pg.locator("#dayBody .nowband").count() == 1)
    c.close()
    print("page errors:", errs); ok("no script errors, nothing blocked by the page rules", not errs, errs[:3])
    br.close()
print("\nALL PASS" if ok_all else "\nSOME FAILED"); sys.exit(0 if ok_all else 1)
