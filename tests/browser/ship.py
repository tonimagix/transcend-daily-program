"""The link of one cruise and the location of the ship. A guest who opens /?c=... before the cruise sees "Your cruise starts
tomorrow", the port, where the ship is, Walk to the ship and Get an Uber, also while another cruise is still running. Never the
program of either cruise. From the start the same phone has its daily program. The general address works as before. The team
types a map link or an address per day, the server finds the point, and an empty day shows nothing to guests."""
import os, sys, json, tempfile, urllib.request, urllib.parse
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get("TC_AXE") or ""
B = "http://localhost:8765"; ok_all = True; MAGIC = "2026-12-05-magic"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"
EVE, START, MID = "2026-12-11T14:00:00Z", "2026-12-12T12:05:00Z", "2026-12-14T10:00:00Z"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:500]) if (extra != "" and not cond) else ""))
clock = lambda at: urllib.request.urlopen(B + "/__clock?at=" + at).read()
WIDE = "document.documentElement.scrollWidth - document.documentElement.clientWidth"
ev = lambda i, t, title: {"id": f"x{i}", "t": t, "e": "", "title": title, "venue": "The Restaurant", "cat": "dining", "note": ""}
NEXT = {"sid": "next-fam", "title": "Winter Rhine", "name": "Client X", "start": "2026-12-12", "from": "13:00", "until": "12:00", "guests": 40, "days": [
    {"port": "Frankfurt", "country": "Germany", "img": "", "arrive": "", "aboard": "", "depart": "", "note": "", "events": [ev(1, "19:00", "Secret welcome dinner")]}] +
    [{"port": p, "country": "Germany", "img": "", "arrive": "08:00", "aboard": "", "depart": "18:00", "note": "", "events": [ev(i, "12:00", "Lunch")]} for i, p in enumerate(["Cochem", "Cologne", "Bonn", "Amsterdam", "Amsterdam", "Amsterdam"], 2)]}
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    clock(EVE); tm = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); ap = tm.new_page(); ap.on("pageerror", lambda e: errs.append("team: " + str(e)))
    if ap.request.get(B + "/api/setup").json().get("needed"): ap.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: ap.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    ver = 0
    def publish(prog):
        global ver; r = ap.request.put(B + "/api/program", headers=H, data=json.dumps({"program": prog, "base": ver, "summary": "test"})); ver = r.json().get("ver", ver); return r
    r = publish(NEXT); ok("a coming cruise is published", r.ok, r.text()[:200])

    # ---------- the server ----------
    get = lambda q="": json.load(urllib.request.urlopen(B + "/api/program" + q))
    g, n, u = get(), get("?c=next-fam"), get("?c=nobody")
    ok("without a link: the running cruise, as before", g["sid"] == MAGIC and "facts" not in g, g.get("sid"))
    ok("with the link: when and where it begins, never its program", n["program"] is None and n["c"] == "before" and n["facts"]["a"] == "2026-12-12T13:00" and n["before"]["port"] == "Frankfurt" and "Secret" not in json.dumps(n) and "Client X" not in json.dumps(n) and "Cochem" not in json.dumps(n), n)
    ok("a cruise nobody knows", u["c"] == "none" and u["program"] is None)
    place = lambda **k: ap.request.post(B + "/api/place", headers=H, data=json.dumps({"port": "Frankfurt", **k})).json()
    ok("a long map link: the pin is read from the link", place(shipLink="https://www.google.com/maps/place/Pier+1/@50.1,8.6,17z/data=!3m1!8m2!3d50.1085!4d8.6825")["at"] == "50.1085,8.6825")
    ok("a short link with a pin", place(shipLink="https://maps.app.goo.gl/pin123")["at"] == "50.1085,8.6825")
    ok("a short link that leads to an address", place(shipLink="https://maps.app.goo.gl/abc") == {"at": "50.108432,8.682346", "name": "Mainkai 35, 60311 Frankfurt", "via": "address", "near": ""}, place(shipLink="https://maps.app.goo.gl/abc"))
    ok("an address", place(shipAddr="Mainkai 35")["at"] == "50.108432,8.682346"); ok("an address nobody finds: no guess", place(shipAddr="Nowhere 1")["at"] == "")
    ok("other sites are never opened", place(shipLink="https://example.com/x")["at"] == "" and ap.request.post(B + "/api/place", headers=H, data=json.dumps({"shipLink": "http://maps.google.com/?q=1.5,2.5"})).status == 400)
    ok("guests cannot use the map search", br.new_context().request.post(B + "/api/place", headers=H, data=json.dumps({"shipAddr": "Mainkai 35"})).status == 401)

    # ---------- the phones ----------
    def phone(at, url="/", ctx=None, w=390, h=844, before=None):
        clock(at); c = ctx or br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, service_workers="block", has_touch=True, is_mobile=True, timezone_id="America/New_York")
        if before: c.add_init_script(before)
        pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("rules: " + m.text[:200]) if "Content Security Policy" in m.text else None)
        pg.clock.install(time=at); pg.goto(B + url); pg.wait_for_timeout(1800); return c, pg
    T = lambda pg: pg.inner_text("#app").replace("\xa0", " ")
    c, pg = phone(EVE, "/?c=next-fam"); t = T(pg)
    ok("the day before: Your cruise starts tomorrow", "Your cruise starts tomorrow" in t.replace("\n", " ") and "Frankfurt" in t and "SATURDAY, DECEMBER 12" in t.upper() and "will be ready for you tomorrow from 1:00 PM" in t, t)
    ok("nothing of the running cruise and no program of the coming one", "Erlangen" not in t and "Secret" not in t and "Cochem" not in t)
    ok("no location entered: nothing about the ship's location", pg.locator(".shipbox").count() == 0 and "Where the ship is" not in t); pg.close()
    NEXT["days"][0].update(shipLink="https://maps.app.goo.gl/pin123", shipAddr="Mainkai 35, 60311 Frankfurt", shipAt="50.1085,8.6825"); ok("the team adds the location", publish(NEXT).ok)
    c, pg = phone(EVE, "/", ctx=c); t = T(pg)
    ok("opened again without the link: the phone still belongs to its cruise", "starts" in t and "Erlangen" not in t, t)
    walk, uber = [urllib.parse.unquote(x) for x in pg.evaluate("[...document.querySelectorAll('.shipbox a')].map(a => a.href)")]
    ok("Walk to the ship: Google Maps on foot to the exact point", walk == "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=50.1085,8.6825", walk)
    ok("Get an Uber: the ship is the destination", uber == "https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=50.1085&dropoff[longitude]=8.6825&dropoff[nickname]=Transcend Connect&dropoff[formatted_address]=Mainkai 35, 60311 Frankfurt", uber)
    ok("the address stands there to read or show", "Mainkai 35, 60311 Frankfurt" in t); ok("nothing off the screen", pg.evaluate(WIDE) <= 0); pg.screenshot(path=SHOTS + "ship_before.png", full_page=True)
    ok("the home screen icon opens this cruise", pg.evaluate("document.querySelector('link[rel=manifest]').getAttribute('href')") == "/api/manifest?c=next-fam" and get and json.load(urllib.request.urlopen(B + "/api/manifest?c=next-fam"))["start_url"] == "/?app=1&c=next-fam")
    if AXE: pg.add_script_tag(path=AXE); res = pg.evaluate("axe.run(document.querySelector('#app'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.target).join(' ')))"); ok("accessibility", res == [], res)
    pg.close(); c.set_offline(False)
    # the old cruise ends at 12:00 PM, the new one starts at 1:00 PM
    c, pg = phone("2026-12-12T11:20:00Z", ctx=c); t = T(pg); ok("between the two cruises: starts today, never Thank you for sailing with us", "Your cruise starts today" in t.replace("\n", " ") and "Thank you" not in t, t); pg.close()
    c, pg = phone(START, ctx=c); t = T(pg); ok("from its start: the daily program, with the ship's location on the day", "Today in Frankfurt" in t.replace("\n", " ") and "Secret welcome dinner" in t and pg.locator(".shipbox a").count() == 2, t); pg.screenshot(path=SHOTS + "ship_day.png", full_page=True); pg.close()
    c, pg = phone(MID, ctx=c); t = T(pg); ok("a day without a location shows nothing", "Today in Cologne" in t.replace("\n", " ") and pg.locator(".shipbox").count() == 0); c.close()
    # a phone that was on the old cruise and gets the link
    c, pg = phone(EVE); ok("the general address: the running cruise", "Erlangen" in T(pg)); pg.close(); c, pg = phone(EVE, "/?c=next-fam", ctx=c); ok("a phone that saw the running cruise first: the link wins", "Your cruise starts tomorrow" in T(pg).replace("\n", " ")); c.close()
    c, pg = phone(EVE, "/?c=nobody"); ok("a link nobody knows: the app works as usual", "Erlangen" in T(pg)); c.close()
    c, pg = phone(EVE, "/?c=next-fam", before="try{localStorage.setItem('tc-team','1')}catch(e){}"); ok("a team member sees what guests see", "Your cruise starts tomorrow" in T(pg).replace("\n", " ")); pg.close()
    c, pg = phone(EVE, ctx=c); ok("...and without the link the app as always", "Erlangen" in T(pg)); c.close()
    for w in (320, 360, 412): c, pg = phone(EVE, "/?c=next-fam", w=w, h=740); ok(f"{w} px: fits", pg.evaluate(WIDE) <= 0); c.close()
    c = br.new_context(viewport={"width": 1366, "height": 860}, service_workers="block", timezone_id="Europe/Berlin"); pg = c.new_page(); clock(EVE); pg.clock.install(time=EVE); pg.goto(B + "/?c=next-fam"); pg.wait_for_timeout(1800)
    box = pg.evaluate("(() => { const p = document.querySelector('.beforepg .photo').getBoundingClientRect(), t = document.querySelector('.beforepg h1').getBoundingClientRect(); return [Math.round(p.width), Math.round(p.height), p.right <= t.left]; })()")
    ok("a laptop: the photo on the left, the words beside it", box[0] > 400 and box[1] > 250 and box[2] and pg.evaluate(WIDE) <= 0, box); pg.screenshot(path=SHOTS + "ship_laptop.png"); c.close()
    # an address without a point: a map button, no Uber
    NEXT["days"][0].pop("shipAt"); NEXT["days"][0].pop("shipLink"); publish(NEXT); c, pg = phone(EVE, "/?c=next-fam"); ok("no exact point: the walk button, no Uber", pg.locator(".shipbox a").count() == 1 and "Uber" not in T(pg)); c.close()
    # opened early by the team: the program's eve
    NEXT["early"] = True; publish(NEXT); c, pg = phone(EVE, "/?c=next-fam"); t = T(pg); ok("a cruise the team opened early: its eve with tomorrow's program, also while the other runs", "begins tomorrow" in t.replace("\n", " ") and "Erlangen" not in t and pg.locator(".shipbox").count() == 1, t); pg.screenshot(path=SHOTS + "ship_early.png", full_page=True); c.close(); NEXT.pop("early"); publish(NEXT)
    # over
    c, pg = phone("2026-12-25T10:00:00Z", "/?c=next-fam"); ok("the link a week after the cruise: the welcome page", "Welcome on board" in T(pg).replace("\n", " "), T(pg)); c.close()

    # ---------- the workspace ----------
    clock(EVE); ap.clock.install(time=EVE); ap.goto(B + "/#crew"); ap.wait_for_selector("body.crewmode", timeout=9000); ap.wait_for_timeout(1200)
    ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(600); ap.click("[data-c=opencruise][data-sid=next-fam]"); ap.wait_for_timeout(1200); ap.click("#cwNav [data-s=program]"); ap.wait_for_timeout(700)
    ap.fill("#shipLink", "https://maps.app.goo.gl/abc"); ap.fill("#shipAddr", ""); ap.click("[data-c=shipfind]"); ap.wait_for_timeout(1500)
    ok("the team: paste a link, press Find it, the address is filled in and the pin can be checked", ap.input_value("#shipAddr") == "Mainkai 35, 60311 Frankfurt" and "Found on the map" in ap.inner_text(".cw-ship") and "50.108432" in ap.get_attribute(".cw-ship a.cw-link", "href"), ap.inner_text(".cw-ship")); ap.locator(".cw-ship").scroll_into_view_if_needed(); ap.screenshot(path=SHOTS + "ship_team.png")
    ap.wait_for_timeout(1500); ap.click("[data-c=publish]"); ap.wait_for_timeout(700); ok("publishing says what changes", "the ship is at Mainkai 35, 60311 Frankfurt" in ap.inner_text("#dlg"), ap.inner_text("#dlg")); ap.click("[data-c=publishgo]"); ap.wait_for_timeout(1500)
    ok("published: guests get the point", get("?c=next-fam")["before"].get("shipAt") == "50.108432,8.682346", get("?c=next-fam")["before"])
    ap.click("#cwNav [data-s=share]"); ap.wait_for_timeout(900); ok("the Share page has the link of this cruise", ap.input_value("#shCruise").endswith("/?c=next-fam"), ap.input_value("#shCruise")); ap.screenshot(path=SHOTS + "ship_share.png", full_page=True)
    ok("no script errors", errs == [], errs); br.close()
print("ALL PASS" if ok_all else "FAILED"); sys.exit(0 if ok_all else 1)
