"""The photo of a day. A port with the ship's own photo shows that. A port without one shows the first photo of its city page,
with the photographer and license on it, in the day header, in the itinerary and in the workspace. The team's own choice in
the Photo field always wins. A photo that does not arrive leaves the brand image."""
import os, sys, json, time, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:500]) if (extra != "" and not cond) else ""))
W = lambda n: f"https://{'thumb' if n % 2 else 'upload'}.wikimedia.org/wikipedia/commons/thumb/a/a{n}/City_{n}.jpg/1280px-City_{n}.jpg"
def found(n, title, w=1600, h=1067, lic="CC BY-SA 4.0", by="Jane Doe"):
    return {"index": n, "title": "File:" + title + ".jpg", "imageinfo": [{"thumburl": W(n), "width": w, "height": h, "mime": "image/jpeg", "descriptionurl": f"https://commons.wikimedia.org/wiki/File:City_{n}.jpg",
            "extmetadata": {"Artist": {"value": by}, "LicenseShortName": {"value": lic}, "ImageDescription": {"value": title}}}]}
COMMONS = {"query": {"pages": [found(1, "Skyline at dusk"), found(2, "Old town and cathedral"), found(6, "Town hall square", by="Max Mustermann"), found(7, "Bridge over the river", lic="CC0", by="")]}}
AI = {"city": {"port": "", "lead": "A city of wine and printing on the Rhine.", "know": ["Fact one."], "see": [["Cathedral", "A thousand years old."]], "photos": [], "ai": True}, "pick": [1, 0, 2]}
CITY = {"port": "Mainz", "lead": "A city of wine and printing on the Rhine.", "know": ["Fact one."], "see": [["Cathedral", "A thousand years old."]], "photos": [{"src": W(1), "by": "Jane Doe", "lic": "CC BY-SA 4.0"}, {"src": W(2), "by": "", "lic": "CC0"}]}
HERO = "(() => { const im = document.querySelector('#stack img'); return {src: im ? im.getAttribute('src') : '', ok: !!im && im.naturalWidth > 0, brand: !!document.querySelector('#stack .brand'), credit: document.querySelector('#capC').textContent, cap: document.querySelector('#capL').textContent, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth}; })()"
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
        if at: pg.clock.install(time=at)
        return c, pg
    SET = "(a) => { const p2 = TC.clone(TC.program); p2.rev = Date.now() + 9e9 + a.n; Object.assign(p2.days[3], a.day); TC.setProgram(p2); }"

    # ---------- guests ----------
    for w, h, mob in ((390, 844, True), (1366, 768, False)):
        c, pg = page(w, h, has_touch=mob, is_mobile=mob); pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(900)
        s = pg.evaluate(HERO); ok(f"{w}: a port with the ship's own photo shows it, without a credit", s["src"] == "img/wurzburg.jpg" and s["credit"] == "", s)
        pg.evaluate(SET, {"n": 1, "day": {"port": "Mainz", "img": "", "city": CITY}}); until(pg, "(document.querySelector('#stack img') || {src: ''}).src.includes('City_1')"); pg.wait_for_timeout(900); s = pg.evaluate(HERO)
        ok(f"{w}: a port without one shows the first photo of its city page", s["src"] == W(1) and s["ok"] and not s["brand"] and s["cap"] == "Mainz, Germany", s)
        ok(f"{w}: the photo names its photographer and license, and the page still fits", s["credit"] == "Photo: Jane Doe, CC BY-SA 4.0" and s["wide"] <= 0 and pg.locator("#capC").is_visible(), s)
        pg.screenshot(path=SHOTS + f"dayphoto_{w}.png")
        (pg.tap if mob else pg.click)('#tabs [data-t="route"]'); pg.wait_for_timeout(900)
        th = pg.evaluate("(() => { const im = document.querySelectorAll('#p-route .stop')[3].querySelector('.pic img'); return {src: im ? im.getAttribute('src') : '', ok: !!im && im.naturalWidth > 0}; })()")
        ok(f"{w}: the itinerary shows the same photo, small", th["src"] == W(1).replace("/1280px-", "/330px-") and th["ok"], th)
        (pg.tap if mob else pg.click)("#p-route .stop >> nth=3"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(1200)
        ok(f"{w}: the city page opens with its two photos", pg.locator("#dlg .gal figure").count() == 2 and pg.evaluate("!document.querySelector('#dlg .cityimg').getAttribute('style')") and pg.evaluate("document.querySelector('#galTrack img').naturalWidth > 0"))
        (pg.tap if mob else pg.click)("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(600); (pg.tap if mob else pg.click)('#tabs [data-t="program"]'); pg.wait_for_timeout(600)
        pg.evaluate(SET, {"n": 2, "day": {"img": "none"}}); pg.wait_for_timeout(900); s = pg.evaluate(HERO)
        ok(f"{w}: the team chose Brand image for the day: no photo, no credit", s["brand"] and s["src"] == "" and s["credit"] == "", s)
        pg.evaluate(SET, {"n": 3, "day": {"img": "bamberg"}}); pg.wait_for_timeout(900); s = pg.evaluate(HERO)
        ok(f"{w}: the team chose a photo for the day: that one wins", s["src"] == "img/bamberg.jpg" and s["credit"] == "", s)
        pg.evaluate(SET, {"n": 4, "day": {"img": "", "city": {**CITY, "photos": [{"src": W(9), "by": "Gone", "lic": "CC0"}]}}}); pg.wait_for_timeout(1500); s = pg.evaluate(HERO)
        ok(f"{w}: the photo does not arrive: the brand image stands in", s["brand"] and s["src"] == "", s)
        c.close()
    c, pg = page(); pg.goto(B + "/"); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(600)
    rules = pg.evaluate("""(c) => [TC.imgOf({port: 'Frankfurt', city: {...c, port: 'Frankfurt'}}), TC.imgOf({port: 'Mainz'}), TC.imgOf({port: 'Mainz', city: {...c, port: 'Koblenz'}}),
      TC.imgOf({port: 'Mainz', city: {...c, photos: [{src: 'https://example.com/a.jpg'}]}}), TC.imgOf({port: 'Mainz', city: {...c, photos: []}}), TC.imgOf({port: 'Mainz', img: 'none', city: c})]""", CITY)
    ok("the ship's own photo comes before a city page photo; another port's page, a foreign address, no photos or Brand image give none", rules == ["frankfurt", None, None, None, None, None], rules); c.close()

    # ---------- the workspace ----------
    c, pg = page(1366, 900, at="2026-12-04T12:00:00Z")
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    c.route("**/api/workspace**", lambda r: (lambda resp: r.fulfill(status=resp.status, content_type="application/json", body=json.dumps({**resp.json(), "ai": True})))(r.fetch()))
    c.route("**/api/city", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(AI)))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(900)
    WS = "(() => { const im = document.querySelector('.photo .stack img'), sel = document.querySelector('[data-df=img]'); return {src: im ? im.getAttribute('src') : '', ok: !!im && im.naturalWidth > 0, auto: sel.options[0].textContent, hint: (document.querySelector('.cw-city .shots + p, .cw-city .lb + .cw-hint') || {textContent: ''}).textContent, on: [...document.querySelectorAll('.shots .shot.on')].map(b => b.dataset.src)}; })()"
    s = pg.evaluate(WS); ok("workspace, Frankfurt: the ship's own photo, and the field says Automatic, Frankfurt", s["src"] == "img/frankfurt.jpg" and s["auto"] == "Automatic, Frankfurt", s)
    pg.click('[data-df="port"]'); pg.keyboard.press("Control+A"); pg.keyboard.type("Mainz"); pg.keyboard.press("Tab"); pg.wait_for_timeout(1500)
    s = pg.evaluate(WS); ok("the port is changed to Mainz, which has no photo of its own: brand image, and the field says so", s["src"] == "" and s["auto"] == "Automatic, brand image", s)
    pg.click(".cw-city [data-c=cityai]"); until(pg, "/Done/.test(document.getElementById('cwToast').textContent)"); pg.wait_for_timeout(900); s = pg.evaluate(WS)
    ok("the AI finds photos: the first chosen one is on top of the day at once", len(s["on"]) == 3 and s["src"] == s["on"][0] and s["ok"], s)
    ok("the field says Automatic, first photo of the city page", s["auto"] == "Automatic, first photo of the city page", s["auto"])
    ok("a line tells the team that the first photo is the photo of the day, and how to change it", "The first photo is also the photo of this day." in pg.inner_text(".cw-city"), pg.inner_text(".cw-city")[:300])
    pg.screenshot(path=SHOTS + "dayphoto_workspace.png")
    second = s["on"][1]; pg.click(".shots .shot.on >> nth=0"); pg.wait_for_timeout(900); s = pg.evaluate(WS)
    ok("the first photo is taken out: the next one moves up and is the photo of the day", s["src"] == second and len(s["on"]) == 2, s)
    pg.select_option("[data-df=img]", "none"); pg.wait_for_timeout(900); s = pg.evaluate(WS)
    ok("Brand image is chosen for the day: no photo on top, the city page keeps its photos", s["src"] == "" and len(s["on"]) == 2, s)
    pg.select_option("[data-df=img]", ""); pg.wait_for_timeout(900); s = pg.evaluate(WS)
    ok("back to Automatic: the city page photo again", s["src"] == second, s)
    c.close()
    ok("no script errors, nothing blocked by the page rules", not errs, errs[:3]); br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
