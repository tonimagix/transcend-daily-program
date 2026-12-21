"""Checks for the release review fixes: weak Wi-Fi, lost ratings, broken photos, the offline helper, the export, saving on close."""
import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))            # the repository
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), "")   # screenshots and downloads land here
os.makedirs(SHOTS, exist_ok=True)
import sys, json
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
OUTKEY = "tc-daily-program-v6-outbox"; HELD = "Safely saved on your phone. It will be sent as soon as the connection returns."; SENT = "Thank you. Your words are now with our team on board."
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:300]) if (extra != "" and not cond) else ""))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w=390, h=844, at="2026-12-08T09:05:00Z", sw="block", **kw):      # a day in the middle of the cruise, unless a check names another
        c = br.new_context(viewport={"width": w, "height": h}, service_workers=sw, **kw); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
        if at: pg.clock.install(time=at)
        return c, pg
    def until(pg, expr, ms=6000):          # the page rules forbid eval, which the built-in wait uses, so this asks in a loop
        import time; end = time.time() + ms / 1000
        while time.time() < end:
            try:
                if pg.evaluate(expr): return True
            except Exception: pass
            pg.wait_for_timeout(100)
        return False
    def load(pg, path="/"):
        pg.goto(B + path); until(pg, "!document.documentElement.classList.contains('boot')", 9000); pg.wait_for_timeout(600)
    outbox = lambda pg: pg.evaluate(f"(JSON.parse(localStorage.getItem('{OUTKEY}') || '[]')).length")
    # an admin, used to read what reached the server
    adm = br.new_context(); ar = adm.request
    if ar.get(B + "/api/setup").json().get("needed"): ar.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: ar.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    texts = lambda: [f["text"] for f in ar.get(B + "/api/feedback?sid=2026-12-05-magic").json()["feedback"]]

    # ---------- the app is opened in a dead spot, then the Wi-Fi comes back ----------
    c, pg = page(has_touch=True, is_mobile=True, at="2026-12-08T09:05:00Z"); c.route("**/api/program", lambda r: r.abort()); load(pg)
    ok("dead spot at launch: the app shows the program it has", pg.locator("#dayBody .row").count() > 3 and pg.evaluate("TC.store.api") is False)
    prog = json.loads(pg.evaluate("JSON.stringify(TC.program)")); prog["days"][3]["note"] = "Fresh from the server"
    r = ar.put(B + "/api/program", headers=H, data=json.dumps({"program": prog, "base": 0, "summary": "review test"})); ver = r.json().get("ver")
    c.unroute("**/api/program"); pg.evaluate("window.dispatchEvent(new Event('online'))")
    back = until(pg, "TC.store.api === true", 5000)
    pg.wait_for_timeout(500)
    ok("Wi-Fi back: the app reaches the server again by itself", back)
    ok("Wi-Fi back: the newest program is on screen", "Fresh from the server" in pg.inner_text("#glance"), pg.inner_text("#glance")[:120])
    c.close()
    # the same from the Team link: no "No connection" once the connection is back
    c, pg = page(1366, 768); c.route("**/api/program", lambda r: r.abort()); load(pg); c.unroute("**/api/program")
    pg.click(".crewlink")
    si = until(pg, "!!document.getElementById('liEmail')", 5000)
    ok("Team link after a dead spot: the sign in sheet opens", si, pg.inner_text("#dlg")[:100] if not si else "")
    c.close()

    # ---------- a rating sent with no connection ----------
    c, pg = page(has_touch=True, is_mobile=True, at="2026-12-08T09:05:00Z"); load(pg)
    pg.tap("#askBtn"); pg.wait_for_timeout(400); c.set_offline(True)
    pg.tap("#dlg .stars button:nth-child(5)"); ok("stars say which one is chosen", pg.evaluate("[...document.querySelectorAll('#dlg .stars button')].map(b => b.getAttribute('aria-pressed')).join()") == "false,false,false,false,true")
    pg.tap('#dlg .opts button >> nth=0'); pg.fill("#fbText", "Sent from a tunnel"); pg.tap('[data-act="sendfb"]'); pg.wait_for_timeout(900)
    ok("no connection: the guest is told the truth", pg.inner_text("#fbState") == HELD, pg.inner_text("#fbState"))
    ok("no connection: the rating is kept on the phone", outbox(pg) == 1 and "Sent from a tunnel" not in texts())
    # the app is closed and opened again, the server still cannot be reached for ratings
    c.route("**/api/feedback", lambda r: r.abort()); c.set_offline(False); load(pg); pg.wait_for_timeout(600)      # the block is in place before the phone is back, so the rating cannot slip out in between
    ok("app closed and opened again: the rating is still waiting", outbox(pg) == 1)
    c.unroute("**/api/feedback"); pg.evaluate("window.dispatchEvent(new Event('online'))")
    sent = until(pg, f"(JSON.parse(localStorage.getItem('{OUTKEY}') || '[]')).length === 0")
    ok("connection back: the rating reaches the team, once", sent and texts().count("Sent from a tunnel") == 1, texts())
    # with a connection nothing changes for the guest
    pg.tap("#askBtn"); pg.wait_for_timeout(400); pg.tap("#dlg .stars button:nth-child(4)"); pg.tap('#dlg .opts button >> nth=1'); pg.fill("#fbText", "Sent with Wi-Fi"); pg.tap('[data-act="sendfb"]'); pg.wait_for_timeout(900)
    ok("with a connection: sent at once, same thank you", pg.inner_text("#fbState") == SENT and outbox(pg) == 0 and texts().count("Sent with Wi-Fi") == 1)
    pg.tap('#reco [data-v="9"]'); pg.wait_for_timeout(700); ok("recommend answer: sent the same way", outbox(pg) == 0 and any(f["kind"] == "recommend" and f["rating"] == 9 for f in ar.get(B + "/api/feedback?sid=2026-12-05-magic").json()["feedback"]))
    c.close()

    # ---------- a photo that does not arrive ----------
    c, pg = page(has_touch=True, is_mobile=True, at="2026-12-09T09:05:00Z"); c.route("**/img/bamberg.jpg", lambda r: r.abort()); load(pg)
    pg.tap("#track .day:nth-child(3)"); pg.wait_for_timeout(1300)
    ok("photo did not arrive: the brand image stands in, no broken picture", "Bamberg" in pg.inner_text("#dayTitle") and pg.evaluate("document.querySelectorAll('#stack > .brand').length") == 1 and pg.evaluate("[...document.querySelectorAll('#stack img')].every(i => i.naturalWidth > 0)"))
    c.unroute("**/img/bamberg.jpg"); pg.tap("#track .day:nth-child(2)"); pg.wait_for_timeout(900); pg.tap("#track .day:nth-child(3)"); pg.wait_for_timeout(1500)
    ok("photo arrives on the next look", pg.evaluate("(() => { const i = document.querySelector('#stack img'); return !!i && i.naturalWidth > 0 && /bamberg/.test(i.src); })()"))
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(500); c.route("**/img/wurzburg.jpg", lambda r: r.abort())
    c.close()
    # a port typed the English way keeps its photo and its city page
    c, pg = page(has_touch=True, is_mobile=True, at="2026-12-12T08:00:00Z"); load(pg)
    pg.evaluate("(() => { const p2 = TC.clone(TC.program); p2.rev = Date.now() + 9e9; p2.days[7].port = 'Nuremberg'; p2.days[7].img = ''; TC.setProgram(p2); })()"); pg.wait_for_timeout(900)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(600); pg.tap("#p-route .stop >> nth=7"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(500)
    ok("Nuremberg or Nürnberg: same photo, same city page", pg.inner_text("#dlg h2") == "Nuremberg" and pg.locator("#dlg .know li").count() >= 4 and pg.locator("#dlg .cityimg img").count() == 1)
    c.close()

    # ---------- a version this tab already ran never causes another refresh ----------
    c, pg = page(has_touch=True, is_mobile=True); load(pg)
    pg.evaluate("window.__old = 1; TC.seen('build-a'); TC.seen('build-b')"); pg.wait_for_timeout(900)
    ok("a new version never reloads the app in front of a guest who is using it", pg.evaluate("window.__old") == 1)
    pg.evaluate("Object.defineProperty(document, 'hidden', {value:true, configurable:true}); document.dispatchEvent(new Event('visibilitychange'))"); until(pg, "window.__old === undefined && !document.documentElement.classList.contains('boot')")
    pg.evaluate("window.__old = 3; TC.seen('build-b'); TC.seen('build-a'); document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(900)
    ok("two answers disagree after a release: no refresh back and forth", pg.evaluate("window.__old") == 3)
    pg.evaluate("TC.seen('build-c'); Object.defineProperty(document, 'hidden', {value:true, configurable:true}); document.dispatchEvent(new Event('visibilitychange'))"); 
    again = until(pg, "window.__old === undefined")
    ok("a really new version still refreshes the app", again)
    c.close()

    # ---------- the offline helper ----------
    c, pg = page(has_touch=True, is_mobile=True, sw="allow", at="2026-12-08T09:05:00Z"); load(pg)
    pg.evaluate("navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)"); pg.wait_for_timeout(1500); load(pg)
    ok("offline helper: in charge of the page", pg.evaluate("!!navigator.serviceWorker.controller"))
    saved = pg.evaluate("caches.keys().then(async ks => { const c = await caches.open(ks[0]); return [ks.join(), (await c.keys()).length]; })")
    ok("offline helper: first save is small, the core only", saved[0] == "tc-daily-v21" and 14 <= saved[1] <= 40, saved)
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(1500); pg.tap('#tabs [data-t="program"]'); pg.wait_for_timeout(2500)
    c.set_offline(True); pg.reload(); 
    up = until(pg, "!document.documentElement.classList.contains('boot')", 9000)
    pg.wait_for_timeout(800)
    ok("no connection at all: the app opens with the program and its photo", up and pg.locator("#dayBody .row").count() > 3 and pg.evaluate("(() => { const i = document.querySelector('#stack img'); return !!i && i.naturalWidth > 0; })()"))
    pg.tap('#tabs [data-t="route"]'); pg.wait_for_timeout(500); pg.tap("#p-route .stop >> nth=0"); pg.wait_for_selector("#dlg[open] h2", timeout=4000); pg.wait_for_timeout(400)
    ok("no connection at all: city pages open", pg.locator("#dlg .know li").count() >= 4)
    odd = pg.evaluate("fetch('crew.js').then(r => r.text()).then(t => t.trim().startsWith('<') ? 'page instead of code' : 'code', e => 'not available')")
    ok("no connection at all: a file that is not saved is reported as missing, never swapped for the page", odd in ("not available", "code"), odd)
    errs[:] = [e for e in errs if "Failed to fetch" not in e and "ERR_INTERNET_DISCONNECTED" not in e]
    c.close()

    # ---------- workspace: export, and saving on close ----------
    for t in ('=HYPERLINK("http://x.test","Click")', "+1+1", "-2 stars really", "@SUM(A1)", "Plain and happy"):
        ar.post(B + "/api/feedback", headers=H, data=json.dumps({"rating": 3, "topic": "Something else", "text": t, "day": 1, "sid": "2026-12-05-magic"}))
    c, pg = page(1366, 768); pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(700)
    ok("workspace: every day of the sailing is there", pg.locator('.cw-days [role="tab"]').count() == 8)
    pg.click('.er [data-f="venue"]'); pg.keyboard.press("End"); pg.keyboard.type(" Z9"); pg.evaluate("window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(500)
    d = pg.request.get(B + "/api/workspace").json()["draft"]["draft"]
    ok("workspace: a change typed just before closing the tab is saved", bool(d) and "Z9" in json.dumps(d))
    pg.click('#cwNav [data-s="feedback"]'); pg.wait_for_timeout(900)
    with pg.expect_download() as dl: pg.click("[data-c=fbcsv]")
    dl.value.save_as(SHOTS + "fb-review.xlsx"); cells = [c for r in __import__("openpyxl").load_workbook(SHOTS + "fb-review.xlsx").active.iter_rows(min_row=7) for c in r]
    texts = [c.value for c in cells if isinstance(c.value, str)]; bad = [c.value for c in cells if c.data_type == "f"]
    ok("export: a comment that looks like a formula is exported as text", all(t in texts for t in ('=HYPERLINK("http://x.test","Click")', "+1+1", "-2 stars really", "@SUM(A1)", "Plain and happy")) and not bad, (bad[:2], texts[:6]))
    c.close()
    print("page errors:", errs); ok("no script errors, nothing blocked by the page rules", not errs, errs[:3])
    br.close()
print("\nALL PASS" if ok_all else "\nSOME FAILED"); sys.exit(0 if ok_all else 1)
