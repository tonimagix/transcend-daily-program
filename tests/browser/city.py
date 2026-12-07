"""City pages: the AI button in the workspace, the photo picker, and the photo gallery guests see."""
import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))            # the repository
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), "")   # screenshots and downloads land here
os.makedirs(SHOTS, exist_ok=True)
import sys, json, time
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:300]) if (extra != "" and not cond) else ""))
W = lambda n: f"https://{'thumb' if n % 2 else 'upload'}.wikimedia.org/wikipedia/commons/thumb/a/a{n}/City_{n}.jpg/1280px-City_{n}.jpg"      # Wikimedia serves pictures from two addresses
TAIL = "?utm_source=commons.wikimedia.org&utm_campaign=index&utm_content=thumbnail"      # what the real service adds to every address it hands out
def found(n, title, w=5000, h=3300, mime="image/jpeg", lic="CC BY-SA 4.0", by="Jane Doe"):
    return {"index": n, "title": "File:" + title + ".jpg", "imageinfo": [{"thumburl": W(n) + TAIL, "width": w, "height": h, "mime": mime, "descriptionurl": f"https://commons.wikimedia.org/wiki/File:City_{n}.jpg",
            "extmetadata": {"Artist": {"value": f'<a href="//commons.wikimedia.org/wiki/User:X">{by}</a>'}, "LicenseShortName": {"value": lic}, "ImageDescription": {"value": f"<b>{title}</b> seen from the river"}}}]}
COMMONS = {"query": {"pages": [found(1, "Skyline at dusk"), found(2, "Old town and cathedral"), found(3, "Map of the city"), found(4, "Tall tower", w=3000, h=4500), found(5, "River bank", lic="GFDL"),
                               found(6, "Town hall square", by="Max Mustermann"), found(7, "Bridge over the river", lic="CC0", by=""), found(8, "Market square in winter"), found(9, "Castle on the hill")]}}
# Shaped like the live answer was when the miss was found: the port came back empty, and the page lost the port it was written for.
AI = {"city": {"port": "", "lead": "A trading city on the river Main.", "know": ["Fact one, from 1240.", "Fact two.", "Fact three.", "Fact four."], "see": [["Old Bridge", "A stone bridge from 1300."], ["Cathedral", "Emperors were crowned here."]], "photos": [], "ai": True}, "pick": [1, 0, 3, 2]}
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; photo = open(os.path.join(ROOT, "site", "img", "frankfurt.jpg"), "rb").read()
    def until(pg, expr, ms=7000):
        end = time.time() + ms / 1000
        while time.time() < end:
            try:
                if pg.evaluate(expr): return True
            except Exception: pass
            pg.wait_for_timeout(100)
        return False
    def page(w=390, h=844, at="2026-12-08T09:05:00Z", **kw):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", **kw); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
        c.route("https://commons.wikimedia.org/w/api.php**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps(COMMONS)))
        c.route(__import__("re").compile(r"^https://(upload|thumb)\.wikimedia\.org/"), lambda r: r.abort() if "City_9" in r.request.url else r.fulfill(status=200, content_type="image/jpeg", body=photo))
        c.route("https://www.google.com/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<title>Google Maps stand-in</title>"))      # the tests never call the real Google Maps
        if at: pg.clock.install(time=at)
        return c, pg
    # ---------- the workspace: one button ----------
    # The workspace opens on today. This browser stands on the day before the cruise, so that is the first day, whatever the date really is.
    c, pg = page(1366, 900, at="2026-12-04T12:00:00Z")
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(900)
    ok("day editor: the city page block is there, with its button", pg.locator(".cw-city").count() == 1 and "find photos" in pg.inner_text(".cw-city [data-c=cityai]").lower() and "built-in page for Frankfurt" in pg.inner_text(".cw-city"), pg.inner_text(".cw-city")[:200])
    pg.click(".cw-city [data-c=cityai]"); until(pg, "document.querySelectorAll('.shots .shot').length > 0")
    on = pg.locator(".shots .shot.on").count(); allshots = pg.locator(".shots .shot").count()
    ok("AI not switched on: photos are still found, the first five are chosen", on == 5 and allshots == 6, [on, allshots])        # 9 found, a map, a tall photo and a GFDL photo are left out
    ok("AI not switched on: the team is told why there is no text", "not switched on" in pg.inner_text("#cwToast"), pg.inner_text("#cwToast"))
    # now with the AI answering
    c.route("**/api/workspace**", lambda r: (lambda resp: r.fulfill(status=resp.status, content_type="application/json", body=json.dumps({**resp.json(), "ai": True})))(r.fetch()))
    c.route("**/api/city", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(AI)))
    pg.reload(); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(900)
    ok("AI switched on: the button says so", "ask the ai again" in pg.inner_text(".cw-city [data-c=cityai]").lower(), pg.inner_text(".cw-city [data-c=cityai]"))
    pg.click(".cw-city [data-c=cityai]"); pg.wait_for_timeout(300)
    ok("a page is already there: the first click only asks, because the AI would replace it", "click again to replace this page" in pg.inner_text(".cw-city [data-c=cityai]").lower() and "Done" not in pg.inner_text("#cwToast"), pg.inner_text(".cw-city [data-c=cityai]"))
    pg.click(".cw-city [data-c=cityai]"); until(pg, "/Done/.test(document.getElementById('cwToast').textContent)"); pg.wait_for_timeout(300)
    srcs = pg.evaluate("[...document.querySelectorAll('.shots .shot.on')].map(b => b.dataset.src.match(/City_(\\d)/)[1]).join()")
    ok("AI: the photos it chose are selected, in its order", srcs == "2,1,7,6", srcs)       # pick [1,0,3,2] of the six that passed (1, 2, 6, 7, 8, 9): 2, 1, 7, 6
    tails = pg.evaluate("[...document.querySelectorAll('.shots .shot')].filter(b => /[?#]/.test(b.dataset.src) || /[?#]/.test(b.querySelector('img').getAttribute('src'))).length")
    ok("the tracking tail Wikimedia adds to photo addresses is cut off (the cause of a live miss: no photo passed the check)", tails == 0, tails)
    ok("AI: the text is in, ready to be read and changed", pg.inner_text(".cw-ed") == "A trading city on the river Main." and pg.input_value(".cw-city textarea >> nth=0").count("\n") == 3 and "Old Bridge: A stone bridge from 1300." in pg.input_value(".cw-city textarea >> nth=1"))
    ok("AI: the page says it was written with AI and must be read", "Written with AI. Read it before you publish." in pg.inner_text(".cw-city"))
    pg.click('.shots .shot.on >> nth=3'); pg.wait_for_timeout(200); pg.click('.shots .shot:not(.on) >> nth=0'); pg.wait_for_timeout(300)
    ok("photos: taken out and put back with a click", pg.locator(".shots .shot.on").count() == 4)
    pg.fill(".cw-city textarea >> nth=0", "Checked fact one.\nChecked fact two."); pg.wait_for_timeout(1900)
    d = pg.request.get(B + "/api/workspace").json()["draft"]["draft"]["days"][0].get("city") or {}
    ok("draft: the city page is saved with the program", d.get("port") == "Frankfurt" and d.get("know") == ["Checked fact one.", "Checked fact two."] and len(d.get("photos", [])) == 4 and d["photos"][0]["by"] == "Jane Doe" and d["photos"][0]["lic"] == "CC BY-SA 4.0", d)
    pg.screenshot(path=SHOTS + "city-editor.png", full_page=True)
    pg.click("[data-c=publish]"); pg.wait_for_selector("[data-c=publishgo]", timeout=5000); pg.click("[data-c=publishgo]"); until(pg, "/Published/.test(document.getElementById('cwToast').textContent)")
    live = pg.request.get(B + "/api/program").json()["program"]["days"][0].get("city") or {}
    ok("publish: guests get the city page with the program", live.get("lead") == "A trading city on the river Main." and len(live.get("photos", [])) == 4)
    # a port renamed: the old page is not shown for the new port
    pg.click('h1 [data-df="port"]'); pg.keyboard.press("Control+A"); pg.keyboard.type("Mainz"); pg.wait_for_timeout(400); pg.click(".cw-city .caps >> nth=0"); pg.wait_for_timeout(500)
    ok("port renamed: the page says it was written for the old port", "written for Frankfurt" in pg.inner_text(".cw-city"), pg.inner_text(".cw-city")[:160])
    c.close()
    # ---------- guests: the gallery ----------
    for w, h, mob in ((390, 844, True), (1366, 768, False)):
        c, pg = page(w, h, at="2026-12-05T13:00:00Z", has_touch=mob, is_mobile=mob); pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(700)
        (pg.tap if mob else pg.click)('#tabs [data-t="route"]'); pg.wait_for_timeout(700); (pg.tap if mob else pg.click)("#p-route .stop >> nth=0"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(1300)
        ok(f"guest {w}: the city page shows four photos, one at a time", pg.locator("#dlg .gal figure").count() == 4 and pg.inner_text("#galN") == "1 / 4" and pg.evaluate("document.querySelector('#galTrack img').naturalWidth > 0"))
        ok(f"guest {w}: each photo names its photographer and license", "Photo: Jane Doe, CC BY-SA 4.0" in pg.inner_text("#dlg .gal figure >> nth=0") and pg.inner_text("#dlg .gal figure >> nth=2").strip() == "Photo: CC0")
        ok(f"guest {w}: the text is the one the team published", pg.inner_text("#dlg .lede") == "A trading city on the river Main." and pg.locator("#dlg .know li").count() == 2 and pg.locator("#dlg .feat li").count() == 2)
        maps = pg.evaluate("[...document.querySelectorAll('#dlg .feat a.go')].map(a => ({h: a.getAttribute('href'), t: a.target, rel: a.rel, label: a.textContent.trim(), aria: a.getAttribute('aria-label'), hgt: Math.round(a.getBoundingClientRect().height)}))")
        ok(f"guest {w}: every place worth seeing has an Open in Google Maps button", len(maps) == 2 and all(m["label"] == "Open in Google Maps" for m in maps) and maps[0]["aria"] == "Old Bridge: open in Google Maps", maps)
        ok(f"guest {w}: the button asks Google Maps for walking directions to that place in that port", len(maps) == 2 and maps[0]["h"] == "https://www.google.com/maps/dir/?api=1&destination=Old%20Bridge%2C%20Frankfurt%2C%20Germany&travelmode=walking", maps[:1])
        ok(f"guest {w}: it opens outside the app and is easy to tap", len(maps) == 2 and all(m["t"] == "_blank" and "noopener" in m["rel"] and m["hgt"] >= 44 for m in maps), maps)
        (pg.tap if mob else pg.click)("#dlg .gal-b.next"); pg.wait_for_timeout(900); n2 = pg.inner_text("#galN"); (pg.tap if mob else pg.click)("#dlg .gal-b.next"); pg.wait_for_timeout(900)
        ok(f"guest {w}: the arrows move through the photos", n2 == "2 / 4" and pg.inner_text("#galN") == "3 / 4", [n2, pg.inner_text("#galN")])
        ok(f"guest {w}: nothing runs off the sheet", pg.evaluate("(() => { const d = document.getElementById('dlg'); return d.scrollWidth <= d.clientWidth; })()"))
        pg.screenshot(path=SHOTS + f"city-guest-{w}.png")
        # a port without its own page keeps the built-in one, with its one photo
        (pg.tap if mob else pg.click)("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(600); (pg.tap if mob else pg.click)("#p-route .stop >> nth=3"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(900)
        ok(f"guest {w}: a port without its own page keeps the built-in one", pg.inner_text("#dlg h2") == "Würzburg" and pg.locator("#dlg .cityimg figure").count() == 1 and pg.locator("#dlg .gal-b").count() == 0 and pg.locator("#dlg .know li").count() >= 4)
        bm = pg.evaluate("[...document.querySelectorAll('#dlg .feat a.go')].map(a => a.getAttribute('href'))")
        ok(f"guest {w}: a built-in place carries the number Google knows it by, so the pin is exact", len(bm) == 4 and bm[0] == "https://www.google.com/maps/dir/?api=1&destination=The%20Residence%2C%20W%C3%BCrzburg%2C%20Germany&destination_place_id=ChIJIXAT0C2QokcRP7mt9f4E7NA&travelmode=walking", bm[:1])
        if mob:      # one tap: Google Maps opens beside the app, the app stays where it was, and the tap is counted for Insights
            sent = []; pg.on("request", lambda r: sent.append(r.post_data or "") if "/api/track" in r.url else None)
            with c.expect_page() as np: pg.tap("#dlg .feat a.go >> nth=0")
            opened = np.value.url; pg.wait_for_timeout(900)
            ok(f"guest {w}: one tap opens Google Maps with the directions", opened.startswith("https://www.google.com/maps/dir/?api=1&destination=The%20Residence"), opened[:120])
            ok(f"guest {w}: the app stays open underneath, on the same city page", pg.inner_text("#dlg h2") == "Würzburg" and pg.evaluate("document.getElementById('dlg').open"))
            ok(f"guest {w}: the tap is counted for Insights, with the place and its port", any('"k":"map"' in s and '"n":"The Residence"' in s and '"r":"Würzburg"' in s for s in sent), sent[-2:])
        c.close()
    # a photo that does not arrive is taken out, the others stay
    c, pg = page(390, 844, at="2026-12-05T13:00:00Z", has_touch=True, is_mobile=True); pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(600)
    pg.evaluate("(() => { const p2 = TC.clone(TC.program); p2.rev = Date.now() + 9e9; p2.days[0].city.photos.push({src: '%s', by: 'Gone', lic: 'CC0'}); TC.setProgram(p2); })()" % W(9)); pg.wait_for_timeout(500)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(600); pg.tap("#p-route .stop >> nth=0"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(600)
    for _ in range(4): pg.tap("#dlg .gal-b.next"); pg.wait_for_timeout(500)
    pg.wait_for_timeout(900)
    ok("guest: a photo that does not arrive is taken out", pg.locator("#dlg .gal figure").count() == 4 and pg.inner_text("#galN").endswith("/ 4"), [pg.locator("#dlg .gal figure").count(), pg.inner_text("#galN")])
    c.close()
    # the smallest phone with larger text switched on: the button still fits
    c, pg = page(320, 640, at="2026-12-05T13:00:00Z", has_touch=True, is_mobile=True); pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(600)
    pg.tap('[data-act="size"]'); pg.wait_for_timeout(300); pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(600); pg.tap("#p-route .stop >> nth=3"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(900)
    fit = pg.evaluate("(() => { const d = document.getElementById('dlg'), r = d.getBoundingClientRect(); const bs = [...d.querySelectorAll('.feat a.go')].map(a => a.getBoundingClientRect()); return {big: document.documentElement.hasAttribute('data-big'), n: bs.length, inside: bs.every(b => b.left >= r.left - 1 && b.right <= r.right + 1), oneLine: bs.every(b => b.height < 80), noScroll: d.scrollWidth <= d.clientWidth}; })()")
    ok("320 wide, larger text: the Google Maps buttons fit on one line inside the sheet", fit["big"] and fit["n"] == 4 and fit["inside"] and fit["oneLine"] and fit["noScroll"], fit); pg.screenshot(path=SHOTS + "city-guest-320-big.png")
    c.close()
    # weak Wi-Fi: a photographer is named only once the photo is on screen, and the ship's own photo of the port lies underneath
    c, pg = page(390, 844, at="2026-12-05T13:00:00Z", has_touch=True, is_mobile=True); held = []
    c.route(__import__("re").compile(r"^https://(upload|thumb)\.wikimedia\.org/"), lambda r: held.append(r))      # the photos are on their way and do not arrive yet
    pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(600)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(600); pg.tap("#p-route .stop >> nth=0"); pg.wait_for_selector("#dlg[open] h2", timeout=6000); pg.wait_for_timeout(500)
    wait = pg.evaluate("(() => { const b = document.querySelector('#dlg .cityimg'), f = b.querySelector('figure'); return [getComputedStyle(b).backgroundImage.includes('img/frankfurt.jpg'), getComputedStyle(f.querySelector('figcaption')).opacity, f.classList.contains('in')]; })()")
    ok("weak Wi-Fi: while the photos are on their way, the ship's own photo of the port shows and no photographer is named yet", wait == [True, "0", False], wait); pg.screenshot(path=SHOTS + "city-guest-waiting.png")
    for r in held[:1]: r.fulfill(status=200, content_type="image/jpeg", body=photo)
    pg.wait_for_timeout(500)
    ok("weak Wi-Fi: when a photo arrives, its photographer is named", pg.evaluate("getComputedStyle(document.querySelector('#dlg .cityimg figure figcaption')).opacity") == "1")
    for r in held[1:]:
        try: r.abort()
        except Exception: pass
    pg.wait_for_timeout(200); c.close()
    # no photo arrives at all: the page keeps the ship's own photo of the port, without arrows or counter
    c, pg = page(390, 844, at="2026-12-05T13:00:00Z", has_touch=True, is_mobile=True)
    c.route(__import__("re").compile(r"^https://(upload|thumb)\.wikimedia\.org/"), lambda r: r.abort())
    pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(600)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(600); pg.tap("#p-route .stop >> nth=0"); pg.wait_for_selector("#dlg[open] h2", timeout=6000)
    until(pg, "!document.querySelector('#dlg .cityimg figure')", 9000)
    none = pg.evaluate("(() => { const b = document.querySelector('#dlg .cityimg'); return b ? [getComputedStyle(b).backgroundImage.includes('img/frankfurt.jpg'), b.querySelectorAll('figure, .gal-b, .gal-n').length, b.getAttribute('role'), b.getAttribute('aria-label'), Math.round(b.getBoundingClientRect().height) > 150] : null; })()")
    ok("no photo arrives: the ship's own photo of the port stays, without arrows or counter", none == [True, 0, "img", "Frankfurt", True], none)
    ok("no photo arrives: the text is all there", pg.inner_text("#dlg .lede") == "A trading city on the river Main." and pg.locator("#dlg .feat li").count() == 2); pg.screenshot(path=SHOTS + "city-guest-none.png")
    c.close()
    print("page errors:", errs); ok("no script errors, nothing blocked by the page rules", not errs, errs[:3])
    br.close()
print("\nALL PASS" if ok_all else "\nSOME FAILED"); sys.exit(0 if ok_all else 1)
