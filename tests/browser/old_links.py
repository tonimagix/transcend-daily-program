import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))            # the repository
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), "")   # screenshots and downloads land here
os.makedirs(SHOTS, exist_ok=True)
import sys
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"
ok = True
def check(name, cond, extra=""):
    global ok; ok = ok and bool(cond); print(("PASS " if cond else "FAIL ") + name + (" " + str(extra) if extra else ""))
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={"width":390,"height":844}, service_workers="block"); pg = c.new_page(); pg.clock.install(time="2026-12-08T09:05:00Z")      # a day in the middle of the sailing
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    r = pg.request.get(B + "/cruise/old-qr-code/day/3"); check("old nested link answers 404 with the fallback page", r.status == 404 and "Opening your" in r.text(), r.status)
    r = pg.request.get(B + "/img/does-not-exist.jpg"); check("missing photo is a real 404, not the app", r.status == 404, r.status)
    r = pg.request.get(B + "/api/program"); check("server still answers under /api/", r.status == 200 and "json" in r.headers.get("content-type",""), r.status)
    pg.goto(B + "/cruise/old-qr-code/day/3"); pg.wait_for_url(B + "/", timeout=8000); pg.wait_for_selector(".nowband, .row, #bar", timeout=8000)
    check("old nested link lands on the daily program", pg.url == B + "/", pg.url)
    check("program is drawn after the hop", pg.locator("header#bar img").count() == 1 and len(pg.inner_text("body")) > 400)
    pg.goto(B + "/staff#crew"); pg.wait_for_url(B + "/#crew", timeout=8000); check("old staff link keeps #crew", pg.url.endswith("/#crew"), pg.url)
    check("no script errors", not errs, errs[:2])
    # the fallback page itself, with scripts off, to see it as a guest would if the hop is blocked
    c2 = b.new_context(viewport={"width":390,"height":844}, java_script_enabled=False, service_workers="block"); p2 = c2.new_page()
    p2.route("**/*", lambda route: route.continue_())
    p2.goto(B + "/old", wait_until="commit"); p2.wait_for_selector("a.btn"); p2.screenshot(path=SHOTS + "fallback-phone.png")
    b.close()
sys.exit(0 if ok else 1)
