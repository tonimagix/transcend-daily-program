import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))            # the repository
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), "")   # screenshots and downloads land here
os.makedirs(SHOTS, exist_ok=True)
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; bad = []; errs = []
with sync_playwright() as p:
    br = p.chromium.launch()
    for w, h in ((320, 568), (360, 740), (390, 844), (430, 932), (768, 1024), (1024, 768), (1366, 768), (1920, 1080)):
        for big in (False, True):
            for at in ("2026-12-04T09:00:00Z", "2026-12-08T09:05:00Z"):
                c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=w < 1000, is_mobile=w < 700); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.clock.install(time=at)
                pg.goto(B + "/"); pg.wait_for_function("!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(500)
                if big: pg.click('[data-act="big"]') if pg.locator('[data-act="big"]').count() else pg.evaluate("document.documentElement.setAttribute('data-big','1')"); pg.wait_for_timeout(200)
                for t in ("program", "route", "feedback", "health"):
                    pg.click(f'#tabs [data-t="{t}"]'); pg.wait_for_timeout(350)
                    o = pg.evaluate("""(() => { const de = document.documentElement; const wide = de.scrollWidth - de.clientWidth; const out = [];
                      document.querySelectorAll('#view *').forEach(e => { if (e.closest('[hidden]') || e.closest('#stack')) return; const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.push(e.tagName + '.' + (e.className || '').toString().slice(0, 30)); });
                      return [wide, out.slice(0, 4)]; })()""")
                    if o[0] > 0 or o[1]: bad.append((w, big, at[:10], t, o))
                pg.click('#tabs [data-t="route"]'); pg.wait_for_timeout(300); pg.click("#p-route .stop >> nth=3"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(450)
                o = pg.evaluate("""(() => { const d = document.getElementById('dlg'); const out = []; d.querySelectorAll('*').forEach(e => { const r = e.getBoundingClientRect(), b = d.getBoundingClientRect(); if (r.width && (r.right > b.right + 1 || r.left < b.left - 1)) out.push(e.tagName + '.' + (e.className || '').toString().slice(0, 30)); }); return [d.scrollWidth - d.clientWidth, out.slice(0, 4)]; })()""")
                if o[0] > 0 or o[1]: bad.append((w, big, at[:10], "city", o))
                c.close()
    br.close()
print("overflow problems:", len(bad)); [print(b) for b in bad[:25]]; print("page errors:", errs[:3])
