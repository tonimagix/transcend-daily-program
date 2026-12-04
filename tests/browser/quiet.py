"""The database sleeps: an open workspace asks only a small question that costs nothing, and still hears about a low rating or a colleague's publish within 45 seconds."""
import os, sys, json, time
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:300]) if (extra != "" and not cond) else ""))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    c = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); pg = c.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
    asked = []; pg.on("request", lambda r: asked.append(r.url.split("/api/")[1].split("?")[0]) if "/api/" in r.url else None)
    pg.clock.install()
    if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(900)
    def tick(n=1):
        for _ in range(n): pg.clock.fast_forward(45000); pg.wait_for_timeout(700)
    db = lambda: pg.request.get(B + "/__asked").json()["n"]          # questions the database has been asked (local server only)
    free = lambda xs: all(a in ("pulse", "program") for a in xs)      # the two requests that never reach the database
    bell = lambda: pg.evaluate("(() => { const b = document.querySelector('#cwBell b'); return b ? +b.textContent : 0; })()")
    # ---------- a quiet workspace: three minutes open, nothing happens ----------
    asked.clear(); d0 = db(); tick(4)
    ok("quiet workspace: it asks the small question every 45 seconds and nothing that reaches the database", asked.count("pulse") == 4 and free(asked), asked)
    ok("quiet workspace: three minutes open, the database was not asked once", db() == d0, [d0, db()])
    # ---------- guests are busy while the workspace is open: still nothing for the database ----------
    for i in range(5):
        pg.request.get(B + "/api/program")
        pg.request.post(B + "/api/track", headers={"origin": B, "content-type": "text/plain"}, data=json.dumps({"sid": "x", "dev": "quiet-" + str(i), "form": "phone", "app": False, "events": [{"k": "open", "d": "2026-12-05", "h": 9}]}))
    ok("guests read the program and send usage counts: the database was not asked once", db() == d0, [d0, db()])
    # ---------- a guest sends a low rating: the alert is there within 45 seconds ----------
    sid = pg.evaluate("TC.program.sid"); b0 = bell(); asked.clear()
    r = pg.request.post(B + "/api/feedback", headers=H, data=json.dumps({"rating": 1, "topic": "Food and dining", "text": "The soup was cold", "day": 1, "port": "Frankfurt", "sid": sid, "cid": "quiet-test-0001"}))
    ok("guest: the rating is taken", r.status == 201, r.status)
    pu = pg.request.get(B + "/api/pulse").json(); ok("the small question says a low rating is waiting", pu.get("n") == 1 and pu.get("low") == 1, pu)
    tick(1)
    ok("low rating: the workspace loads the news", "workspace" in asked, asked)
    ok("low rating: the alert count goes up by one", bell() == b0 + 1, [b0, bell()])
    ok("low rating: nothing is left waiting", pg.request.get(B + "/api/pulse").json().get("n") == 0)
    asked.clear(); d1 = db(); tick(2)
    ok("afterwards the workspace is quiet again", free(asked) and db() == d1, [asked, d1, db()])
    # ---------- a good rating can wait: the database is not woken for it, and it is in after 15 minutes at the latest ----------
    pg.request.post(B + "/api/feedback", headers=H, data=json.dumps({"rating": 5, "topic": "Food and dining", "text": "Wonderful dinner", "day": 1, "port": "Frankfurt", "sid": sid, "cid": "quiet-test-0002"}))
    asked.clear(); d3 = db(); tick(3)
    ok("good rating: the workspace lets it wait, the database is not asked", free(asked) and db() == d3 and pg.request.get(B + "/api/pulse").json().get("n") == 1, [asked, d3, db()])
    pg.clock.fast_forward(14 * 60000); pg.wait_for_timeout(900)
    ok("good rating: after 15 minutes it is moved in", pg.request.get(B + "/api/pulse").json().get("n") == 0 and "workspace" in asked, asked[-6:])
    # ---------- a colleague publishes: the open workspace shows it within 45 seconds ----------
    w = pg.request.get(B + "/api/workspace", headers=H).json(); prog = pg.evaluate("(() => { const p = TC.clone(TC.program); p.title = 'Published by a colleague'; return p; })()")
    r = pg.request.put(B + "/api/program", headers=H, data=json.dumps({"program": prog, "base": w["ver"], "summary": "Quiet test"}))
    ok("colleague: the publish is accepted", r.status == 200, r.text()[:200])
    asked.clear(); tick(1)
    ok("colleague published: the workspace loads the news", "workspace" in asked, asked)
    ok("colleague published: the workspace shows the new program", pg.evaluate("TC.program.title") == "Published by a colleague", pg.evaluate("TC.program.title"))
    # ---------- guests get the published program without the database ----------
    g = pg.request.get(B + "/api/program").json()
    ok("guests: the new program is what phones get", g.get("ver") == r.json().get("ver") and g["program"]["title"] == "Published by a colleague")
    # ---------- the team's own typing does not make the workspace reload itself in a loop ----------
    tick(1); asked.clear(); d2 = db(); tick(3)
    ok("after the news is in, the workspace is quiet again", free(asked) and asked.count("pulse") == 3 and db() == d2, [asked, d2, db()])
    print("page errors:", errs); ok("no script errors, nothing blocked by the page rules", not errs, errs[:3])
    br.close()
print("\nALL PASS" if ok_all else "\nSOME FAILED"); sys.exit(0 if ok_all else 1)
