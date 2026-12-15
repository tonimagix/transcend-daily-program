"""Accessibility (axe-core) on every screen, tap-target sizes, and load weight on a slow phone connection."""
import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))            # the repository
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), "")   # screenshots and downloads land here
os.makedirs(SHOTS, exist_ok=True)
import json, sys
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; AXE = open(os.environ.get("TC_AXE") or os.path.join(ROOT, "node_modules", "axe-core", "axe.min.js")).read()
RUN = "async () => { const r = await axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']}}); return r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, ex: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\\n').slice(1, 2).join(' ').trim().slice(0, 140))})); }"
found = {}
def axe(pg, where):
    pg.add_script_tag(content=AXE); v = pg.evaluate(RUN)
    for x in v: found.setdefault(x["id"], {"impact": x["impact"], "help": x["help"], "where": [], "ex": x["ex"]})["where"].append(f"{where}({x['n']})")
with sync_playwright() as p:
    br = p.chromium.launch()
    for w, h, name in ((390, 844, "phone"), (1366, 768, "laptop")):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=w < 700, is_mobile=w < 700); pg = c.new_page(); pg.clock.install(time="2026-12-08T09:05:00Z")
        pg.goto(B + "/"); pg.wait_for_function("!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(800)
        axe(pg, name + ":program")
        if name == "phone":
            small = pg.evaluate("""() => [...document.querySelectorAll('button, a, input, textarea, select')].filter(e => e.offsetParent && !e.closest('[hidden]')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), (e.className || e.tagName).toString().slice(0, 24), (e.innerText || '').trim().slice(0, 18)]; }).filter(x => x[0] < 44 || x[1] < 44)""")
            print("phone program, targets under 44px:", small[:12])
            fonts = pg.evaluate("""() => { const m = {}; document.querySelectorAll('#app *').forEach(e => { if (!e.offsetParent || !e.childNodes.length) return; const t = [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()); if (!t) return; const s = parseFloat(getComputedStyle(e).fontSize); if (s < 13){ const k = s.toFixed(1) + 'px ' + (e.className || e.tagName).toString().slice(0, 20); m[k] = (m[k] || 0) + 1; } }); return m; }""")
            print("phone program, text under 13px:", fonts)
        pg.click('#tabs [data-t="route"]'); pg.wait_for_timeout(600); axe(pg, name + ":itinerary")
        pg.click("#p-route .stop >> nth=3"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(600); axe(pg, name + ":city")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
        pg.click("#askBtn"); pg.wait_for_timeout(900); axe(pg, name + ":feedback"); pg.click("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(500)
        pg.click('#tabs [data-t="health"]'); pg.wait_for_timeout(600); axe(pg, name + ":health")
        pg.click('#tabs [data-t="program"]'); pg.wait_for_timeout(500); pg.click("#dayBody .row >> nth=0"); pg.wait_for_selector("#dlg[open]"); pg.wait_for_timeout(500); axe(pg, name + ":event")
        # keyboard: is focus inside the sheet, does Escape close and return focus
        if name == "laptop":
            inside = pg.evaluate("document.getElementById('dlg').contains(document.activeElement)"); pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
            back = pg.evaluate("(document.activeElement.className || document.activeElement.tagName).toString().slice(0, 30)")
            print("keyboard: focus inside sheet", inside, "| after Escape focus is on:", back)
            pg.keyboard.press("Tab"); ring = pg.evaluate("(() => { const e = document.activeElement, s = getComputedStyle(e); return [e.tagName, s.outlineStyle, s.outlineWidth]; })()"); print("keyboard: focus ring", ring)
        c.close()
    # the welcome page: what a guest sees when no cruise is running (the server and the phone both stand on the day after the cruise)
    for w, h, name in ((390, 844, "phone"), (1366, 768, "laptop")):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=w < 700, is_mobile=w < 700); pg = c.new_page(); pg.request.get(B + "/__clock?at=2026-12-13T09:00:00Z"); pg.clock.install(time="2026-12-13T09:00:00Z")
        pg.goto(B + "/"); pg.wait_for_function("!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(800)
        print("welcome page on the", name + ":", pg.locator(".closedpg").count() == 1); axe(pg, name + ":welcome"); pg.request.get(B + "/__clock?at=2026-12-08T09:00:00%2B01:00"); c.close()
    # workspace
    c = br.new_context(viewport={"width": 1366, "height": 768}, service_workers="block"); pg = c.new_page()
    need = pg.request.get(B + "/api/setup").json().get("needed"); H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
    if need: pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": "probe@transcendcruises.com", "password": "probe-pass-2026", "code": "LOCAL-SETUP"}))
    else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": "probe@transcendcruises.com", "password": "probe-pass-2026"}))
    pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(800)
    for s in ("program", "feedback", "insights", "settings", "team", "share"):
        pg.click(f'#cwNav [data-s="{s}"]'); pg.wait_for_timeout(800); axe(pg, "workspace:" + s)
    c.close()
    print("\n=== accessibility findings ===")
    for k, v in sorted(found.items(), key=lambda kv: {"critical": 0, "serious": 1, "moderate": 2, "minor": 3}.get(kv[1]["impact"], 4)):
        print(f"[{v['impact']}] {k}: {v['help']}\n    where: {', '.join(v['where'])}\n    e.g. {v['ex'][0] if v['ex'] else ''}")
    # weight and speed on a slow phone connection (ship Wi-Fi: 1.5 Mbit down, 150 ms)
    c = br.new_context(viewport={"width": 390, "height": 844}, service_workers="block", has_touch=True, is_mobile=True)
    # the moment the page is shown is written down by the page itself, so the measuring does not depend on how often this script looks
    c.add_init_script("new MutationObserver(() => { if (!window.__shown && document.body && !document.documentElement.classList.contains('boot')) window.__shown = performance.now(); }).observe(document, {attributes:true, subtree:true, attributeFilter:['class']});")
    pg = c.new_page()
    cdp = c.new_cdp_session(pg); cdp.send("Network.enable"); cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 150, "downloadThroughput": 1.5 * 1024 * 1024 / 8, "uploadThroughput": 750 * 1024 / 8})
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    sizes = {}; pg.on("response", lambda r: sizes.__setitem__(r.url.replace(B, ""), 0))
    def fin(ev): sizes[ev.get("requestId")] = ev.get("encodedDataLength", 0)
    cdp.on("Network.loadingFinished", fin)
    # a moment in the middle of the cruise, the page with the most on it. The link with a shown moment is used, because a set clock would stop the browser's own measuring.
    pg.goto(B + "/?as=2026-12-07T14:30"); pg.wait_for_timeout(2500); shown = pg.evaluate("window.__shown || -1")
    paint = pg.evaluate("(performance.getEntriesByType('paint').find(x => x.name === 'first-contentful-paint') || {}).startTime || 0")
    pg.wait_for_timeout(9000)
    res = pg.evaluate("performance.getEntriesByType('resource').map(r => [r.name.replace(location.origin, ''), r.transferSize, Math.round(r.responseEnd)])")
    nav = pg.evaluate("(() => { const n = performance.getEntriesByType('navigation')[0]; return [n.transferSize, Math.round(n.responseEnd)]; })()")
    first = [r for r in res if r[2] <= shown + 50]; total = nav[0] + sum(r[1] for r in res)
    print("\n=== slow phone connection (1.5 Mbit, 150 ms, slow CPU) ===")
    print("page shown after", round(shown), "ms | first paint", round(paint), "ms | page itself", nav[0], "bytes")
    print("before the page shows:", len(first), "files,", nav[0] + sum(r[1] for r in first), "bytes")
    print("after 9 s:", len(res), "files,", total, "bytes"); print("largest:", sorted(res, key=lambda r: -r[1])[:8])
    cls = pg.evaluate("new Promise(r => { let s = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) s += e.value; }).observe({type: 'layout-shift', buffered: true}); setTimeout(() => r(s), 300); })")
    lcp = pg.evaluate("new Promise(r => { let v = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) v = e.startTime; }).observe({type: 'largest-contentful-paint', buffered: true}); setTimeout(() => r(v), 300); })")
    print("layout shift:", round(cls, 4), "| largest paint:", round(lcp), "ms")
    br.close()
