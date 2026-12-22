"""How it looks, checked with a ruler. Times never touch the lines between them, on any phone and on a folding phone, closed and
open. The three dates stand on one line. What is happening now comes before the weather on a phone. No grey strips beside the
page on any width. In the workspace on a phone the assistant never covers Publish, and the events come before the settings of the day."""
import os, sys, json, subprocess, tempfile, urllib.request
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
B = "http://localhost:8765"; ok_all = True; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; AT = "2026-12-07T13:20:00Z"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
urllib.request.urlopen(B + "/__clock?at=" + AT).read()
# the words of every cell of the facts, measured against the edges of the cell
ROOM = """(() => { const out = []; for (const f of document.querySelectorAll('#p-program .facts')) for (const c of f.children) for (const e of c.children) { const r = document.createRange(); r.selectNodeContents(e); const w = r.getBoundingClientRect(), b = c.getBoundingClientRect(), line = parseFloat(getComputedStyle(c).borderLeftWidth) > 0;
  const next = c.nextElementSibling, side = next && next.getBoundingClientRect().top === b.top; if ((side && b.right - w.right < 4) || (line && w.left - b.left < 8)) out.push(e.textContent.trim() + ' ' + Math.round(b.right - w.right) + ' ' + Math.round(w.left - b.left)); } return out; })()"""
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    adm = br.new_context(); rq = adm.request
    if rq.get(B + "/api/setup").json().get("needed"): rq.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: rq.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "site", "program.js")
    prog = json.loads(subprocess.check_output(["node", "-e", "const w={};new Function('window','self',require('fs').readFileSync(process.argv[1],'utf8'))(w,w);console.log(JSON.stringify(w.TC_PROGRAM))", root]))
    for d in prog["days"]: d.update(arrive="10:45", aboard="22:30", depart="23:59")      # the widest times there are
    r = rq.put(B + "/api/program", headers=H, data=json.dumps({"program": prog, "base": 0, "summary": "t"})); ok("published with an all aboard time on every day", r.ok, r.text()[:200])
    def page(w, h, big=False):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=True, is_mobile=w < 1000, timezone_id="Europe/Berlin"); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
        if big: c.add_init_script("try { localStorage.setItem('tc-daily-program-v6-big', '1') } catch(e){}")
        pg.clock.install(time=AT); pg.goto(B + "/"); pg.wait_for_timeout(1500); return c, pg
    # the brand's letters and colors, from the guidelines: Georgia and Calibri (or their open twins), Midnight Blue and Butter Yellow
    c, pg = page(390, 844); look = pg.evaluate("""(() => { const f = e => getComputedStyle(e), h = document.querySelector('#p-program h1'), top = document.querySelector('header'); return {title:f(h).fontFamily, text:f(document.body).fontFamily, ink:f(h).color, loaded:[...document.fonts].filter(x => x.status === 'loaded').map(x => x.family.replace(/"/g, '')), failed:[...document.fonts].filter(x => x.status === 'error').length}; })()""")
    ok("titles in Georgia, text in Calibri, in Midnight Blue", "TC Serif" in look["title"] and "TC Sans" in look["text"] and look["ink"] == "rgb(8, 26, 61)", look)
    ok("the letters load, none is missing", {"TC Serif", "TC Sans", "TC Figures"} <= set(look["loaded"]) and look["failed"] == 0, look)
    BOLD = "[...new Set([...document.querySelectorAll('body *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && +getComputedStyle(e).fontWeight > 400).map(e => e.tagName + '.' + e.className))]"
    ok("nothing is bold in the guest app", pg.evaluate(BOLD) == [], pg.evaluate(BOLD))
    edges = page(390, 844, True); left = edges[1].evaluate("[...new Set([...document.querySelectorAll('#p-program .facts dt')].map(e => Math.round(e.getBoundingClientRect().left)))]"); ok("larger text: every label starts on the same edge", len(left) == 1, left); edges[0].close(); c.close()
    for w, h, name in ((320, 568, "smallest phone"), (344, 882, "folding phone, closed"), (360, 740, "phone"), (390, 844, "phone"), (430, 932, "large phone"), (560, 900, "between"), (690, 829, "folding phone, open"), (829, 690, "folding phone, open, turned"), (844, 390, "phone on its side"), (768, 1024, "tablet"), (1024, 768, "tablet, turned"), (1440, 900, "laptop"), (2560, 1300, "wide monitor")):
        for big in (False, True):
            c, pg = page(w, h, big); t = pg.evaluate(ROOM); lab = f"{w} {name}{', larger text' if big else ''}"
            ok(f"{lab}: times and labels keep clear of the lines", t == [], t)
            ok(f"{lab}: nothing sideways, no grey strip beside the page", pg.evaluate("document.documentElement.scrollWidth <= innerWidth && (innerWidth <= 480 || document.getElementById('app').getBoundingClientRect().width >= document.documentElement.clientWidth - 1)"))
            if not big:
                y = pg.evaluate("[...document.querySelectorAll('#track .day .n')].map(e => Math.round(e.getBoundingClientRect().top))"); ok(f"{lab}: the three dates stand on one line", len(set(y)) == 1, y)
                if w < 640: ok(f"{lab}: what is happening now comes before the weather, and starts on the first screen of a normal phone", pg.evaluate("document.querySelector('#dayBody .nowband').getBoundingClientRect().top < document.querySelector('#glance .wx').getBoundingClientRect().top") and (h < 800 or pg.evaluate("document.querySelector('#dayBody .nowband').getBoundingClientRect().top < innerHeight - 70")))
                if w in (344, 690): pg.screenshot(path=SHOTS + f"design_{w}.png")
            c.close()
    # ---------- a laptop and a monitor, with the height a browser really leaves ----------
    for w, h in ((1024, 700), (1366, 650), (1536, 730), (1440, 820), (1920, 970), (2560, 1300)):
        c, pg = page(w, h); top = lambda q: pg.evaluate("q => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }", q)
        f = top("#glance .facts"); ok(f"{w} x {h}: the times of the port are on the first screen", f[3] <= h, f)
        pg.evaluate("scrollTo(0, document.querySelector('.band').getBoundingClientRect().top + scrollY - innerHeight)"); pg.wait_for_timeout(400); g, b = top("#glance"), top(".bar")
        ok(f"{w} x {h}: the times stay in view below the header while the guest reads down", g[1] >= b[3] and g[1] < h / 2 and g[3] <= top(".band")[1], [g, b])
        pg.evaluate("scrollTo(0, 0)"); left = top("#dayTitle h1")[0]; pg.locator("[data-act=tab][data-t=health]").first.click(); pg.wait_for_timeout(900); ok(f"{w} x {h}: Health starts on the same edge as the program", abs(top("#p-health h1")[0] - left) <= 1, [left, top("#p-health h1")]); c.close()
    # ---------- the workspace on a phone, with the assistant on ----------
    for w, h in ((344, 882), (390, 844), (690, 829)):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=True, is_mobile=True, storage_state=adm.storage_state()); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("**/api/workspace**", lambda r: (lambda a: r.fulfill(status=a.status, content_type="application/json", body=json.dumps({**a.json(), "ai": True})))(r.fetch()))
        pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1500)
        ok(f"{w}: nothing to publish: only the assistant stands at the bottom", pg.locator("#cwAi").is_visible() and not pg.locator("#cwPublish").is_visible())
        ok(f"{w}: the events come before the settings of the day", pg.evaluate("document.querySelector('.cw-b .er').getBoundingClientRect().top < document.querySelector('.cw-ship').getBoundingClientRect().top && document.querySelector('.cw-b .er').getBoundingClientRect().top > document.querySelector('.cw-grid .facts').getBoundingClientRect().top"))
        pg.evaluate("(() => { const el = document.querySelector('.er [data-f=title]'); el.textContent = 'Design Check'; el.dispatchEvent(new Event('input', {bubbles: true})); })()"); pg.wait_for_timeout(1800)
        r = pg.evaluate("(() => { const a = document.getElementById('cwAi').getBoundingClientRect(), b = document.getElementById('cwPublish').getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return [a.bottom <= b.top, !!t.closest('#cwPublish')]; })()"); ok(f"{w}: something to publish: Publish is there and nothing covers it", r == [True, True], r)
        pg.tap("#cwPublish"); pg.wait_for_timeout(800); ok(f"{w}: a tap on Publish opens the check before publishing", "Publish to guests?" in " ".join(pg.inner_text("#dlg").split())); pg.tap("#dlg [data-act=close]"); pg.wait_for_timeout(500)
        pg.click("#cwDiscard"); pg.wait_for_timeout(300); pg.click("#cwDiscard"); pg.wait_for_timeout(1500); c.close()
    c = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block", storage_state=adm.storage_state()); pg = c.new_page(); pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1200); heavy = {}
    for k in ("program", "guests", "feedback", "settings", "team", "share", "insights"):
        pg.locator(f"[data-c=nav][data-s={k}]").first.click(); pg.wait_for_timeout(900); t = pg.evaluate(BOLD)
        if t: heavy[k] = t
    edge = pg.evaluate("document.querySelector('.cw-cruise').getBoundingClientRect().right - parseFloat(getComputedStyle(document.querySelector('.cw-cruise')).paddingRight)"); off = {}
    for k in ("guests", "settings", "team"):
        pg.locator(f"[data-c=nav][data-s={k}]").first.click(); pg.wait_for_timeout(700); r = pg.evaluate("Math.max(...[...document.querySelectorAll('.pg, .pg table')].map(e => Math.round(e.getBoundingClientRect().right)))")
        if abs(r - edge) > 2: off[k] = [r, edge]
    ok("every page of the workspace ends on the same edge", off == {}, off)
    ok("nothing is bold in the workspace", heavy == {}, heavy); c.close()
    ok("no errors on any page", errs == [], errs[:5]); br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
