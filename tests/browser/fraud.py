"""Fraud protection. A guest phone that sends one survey is left alone. A second survey for the same cruise, or a rating
from a phone where the crew code was used, becomes a case on the FraudProt page. Discard and Ban ask twice. A discarded
rating leaves the numbers and comes back with Approve. A banned phone gets the usual answer and is kept out."""
import os, sys, json, tempfile, time
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SID = "2026-12-05-magic"
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:300]) if (extra != "" and not cond) else ""))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    c = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); pg = c.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    post = lambda path, data, dev="": pg.request.post(B + "/api/" + path, headers={**H, **({"x-dev": dev} if dev else {})}, data=json.dumps(data))
    fp = {"ua": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari", "scr": "390x844@3", "tz": "Europe/Berlin", "lang": "en-US", "touch": "5"}
    survey = lambda dev, cid: post("feedback", {"sid": SID, "kind": "survey", "rating": 5, "answers": {"Cleanliness": 5}, "cid": cid, "dev": dev, "fp": fp, "page": "feedback"})
    ok("a guest phone sends its survey", survey("fraud-guest-phone-1", "fraud-ui-a-0001").status == 201)
    ok("the same phone sends a second survey for the same cruise", survey("fraud-guest-phone-1", "fraud-ui-a-0002").status == 201)
    ok("the crew code is used on another phone", "crew" in post("guest", {"name": "crew", "room": "400"}, "fraud-crew-phone-1").json())
    ok("that phone sends a guest rating", post("feedback", {"sid": SID, "rating": 5, "topic": "Service and crew", "cid": "fraud-ui-c-0001", "dev": "fraud-crew-phone-1", "fp": fp, "page": "program"}).status == 201)
    cases = lambda: pg.request.get(B + "/api/fraud", headers=H).json()["cases"]
    n_fb = lambda: len(pg.request.get(B + "/api/feedback?sid=" + SID, headers=H).json()["feedback"])
    cs = cases(); ok("two cases, both waiting", sorted((x["ref"], x["status"], ",".join(x["reasons"])) for x in cs) == [("fraud-ui-a-0002", "open", "twice"), ("fraud-ui-c-0001", "open", "crew")], cs)
    before = n_fb()
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(900)
    pg.click('#cwNav button[data-s="feedback"]'); pg.wait_for_selector(".fr-link", timeout=9000)
    ok("the KPI page says two ratings wait for a fraud check", "2 ratings are waiting for a fraud check" in pg.inner_text(".fr-link"), pg.inner_text(".fr-link"))
    pg.click('.fr-link button'); pg.wait_for_selector(".fr-case", timeout=9000)
    t = pg.inner_text(".fr")
    ok("the page lists both cases with their reasons", pg.locator(".fr-case").count() == 2 and "Crew phone sent guest feedback" in t and "Second survey for the same cruise" in t)
    ok("it shows the phone ID, the fingerprint, the browser and the page", all(w in t for w in ["fraud-crew-phone-1", "390x844@3", "iPhone", "Europe/Berlin", "crew code"]) and "ON PAGE" in t.upper())
    ok("no location anywhere", "No names, no staterooms, no location".upper() in t.upper() and "latitude" not in t.lower())
    pg.wait_for_timeout(1500); pg.screenshot(path=SHOTS + "fraud_1366.png", full_page=True)
    card = pg.locator(".fr-case", has_text="Second survey"); d = card.locator('[data-a="discard"]')
    d.click(); pg.wait_for_timeout(300)
    ok("Discard asks first", d.inner_text().strip().lower() == "tap again to discard" and n_fb() == before, d.inner_text())
    d.click(); pg.wait_for_selector(".fr-case.discarded", timeout=9000)
    ok("discarded: the survey has left the numbers", n_fb() == before - 2, (before, n_fb()))
    pg.locator(".fr-case.discarded").locator('[data-a="approve"]').click(); pg.wait_for_selector(".fr-case.approved", timeout=9000)
    ok("approved: it counts again", n_fb() == before, (before, n_fb()))
    card = pg.locator(".fr-case", has_text="Crew phone"); b = card.locator('[data-a="ban"]')
    b.click(); pg.wait_for_timeout(300); ok("Ban asks first", b.inner_text().strip().lower() == "tap again to ban")
    b.click(); pg.wait_for_selector('.fr-case [data-a="unban"]', timeout=9000)
    r = post("feedback", {"sid": SID, "rating": 5, "topic": "Service and crew", "cid": "fraud-ui-c-0002", "dev": "fraud-crew-phone-1", "fp": fp, "page": "program"})
    ok("the banned phone gets the usual answer", r.status == 201 and r.json() == {"ok": True}, r.text())
    cs = cases(); ok("its new rating is blocked and not counted", [x["status"] for x in cs if x["ref"] == "fraud-ui-c-0002"] == ["blocked"] and n_fb() == before, cs)
    for w in (390, 360, 412):
        pg.set_viewport_size({"width": w, "height": 800}); pg.reload(); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(700)
        pg.click('#cwNav button[data-s="feedback"]'); pg.wait_for_selector(".fr-link", timeout=9000); pg.click('.fr-link button'); pg.wait_for_selector(".fr-case", timeout=9000)
        wide = pg.evaluate("[...document.querySelectorAll('.fr *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).length")
        ok(f"{w} wide: nothing runs off the screen", wide == 0 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), wide)
        if w == 390: pg.wait_for_timeout(1500); pg.screenshot(path=SHOTS + "fraud_390.png", full_page=True)
    # the list downloads as a real Excel file
    pg.set_viewport_size({"width": 1366, "height": 900}); pg.click('.fr-link button'); pg.wait_for_selector('[data-c="fbcsv"]', timeout=9000)
    with pg.expect_download(timeout=20000) as dl: pg.click('[data-c="fbcsv"]')
    f = dl.value; head = open(f.path(), "rb").read(2)
    ok("Download spreadsheet saves a real Excel file with the Transcend name", f.suggested_filename.startswith("Transcend Guest Feedback - ") and f.suggested_filename.endswith(".xlsx") and head == b"PK", f.suggested_filename)
    # the ship team: sees what was flagged, never the phone, and can only say "real guest"
    made = pg.request.post(B + "/api/users", headers=H, data=json.dumps({"name": "Deck Hand", "email": "deck-fraud@ship.co", "role": "ship"})).json()
    c2 = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); sp = c2.new_page(); sp.on("pageerror", lambda e: errs.append(str(e)))
    sp.request.post(B + "/api/login", headers=H, data=json.dumps({"email": "deck-fraud@ship.co", "password": made["code"]}))
    sp.request.post(B + "/api/password", headers=H, data=json.dumps({"current": made["code"], "next": "deck-hand-password-1"}))
    sp.goto(B + "/#crew"); sp.wait_for_selector("body.crewmode", timeout=9000); sp.wait_for_timeout(900)
    sp.click('#cwNav button[data-s="feedback"]'); sp.wait_for_selector(".fr-link", timeout=9000); sp.click('.fr-link button'); sp.wait_for_selector(".fr-case", timeout=9000)
    t = sp.inner_text(".fr")
    ok("ship team: the cases without any phone detail", "fraud-crew-phone-1" not in t and "390x844" not in t and "FINGERPRINT" not in t.upper() and "Crew phone sent guest feedback" in t, t[:300])
    ok("ship team: no approve, discard or ban", sp.locator('.fr [data-a="approve"], .fr [data-a="discard"], .fr [data-a="ban"], .fr [data-a="unban"]').count() == 0)
    r = sp.locator('.fr-case [data-a="real"]').first; r.click(); sp.wait_for_timeout(300); ok("the real guest button asks first", r.inner_text().strip().lower() == "tap again to confirm"); r.click(); sp.wait_for_selector(".fr-real", timeout=9000)
    sp.wait_for_timeout(1200); sp.screenshot(path=SHOTS + "fraud_ship.png", full_page=True)
    ok("the admin sees who said it is a real guest", any(x.get("realBy") == "Deck Hand" for x in cases()))
    ok("it changed no number", n_fb() == before, (before, n_fb()))
    ok("no page errors", not errs, errs)
    br.close()
print("ALL PASS" if ok_all else "SOME CHECKS FAILED"); sys.exit(0 if ok_all else 1)
