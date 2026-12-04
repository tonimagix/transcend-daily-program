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
    # ---------- the team workspace, from the smallest phone to a laptop: executives read their reports on a phone ----------
    import json
    H = {"x-tc": "1", "origin": B, "content-type": "application/json"}; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"
    OUT = """(() => { const de = document.documentElement, out = [];
      document.querySelectorAll('#crew *').forEach(e => { if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') return; if (e.closest('.cw-tabs') || e.closest('.cw-days') || e.closest('[hidden]') || e.classList.contains('vh')) return;
        const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.push((e.id ? '#' + e.id : e.tagName + '.' + String(e.className || '').slice(0, 24)) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); });
      const head = ['#cwBell', '#cwAcct', '[data-c=exit]'].map(q => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return r.width > 20 && r.left >= 0 && r.right <= innerWidth && (innerWidth >= 700 || r.height >= 40); });
      const logo = document.querySelector('.cw-bar img').getBoundingClientRect();
      const tabs = [...document.querySelectorAll('#cwNav button')], fit = tabs.every(b => b.scrollWidth <= b.clientWidth + 1), apart = tabs.every((b, i) => { if (!i) return true; const r = document.createRange(); r.selectNodeContents(tabs[i - 1]); const a = r.getBoundingClientRect(); r.selectNodeContents(b); return r.getBoundingClientRect().left - a.right >= 6; });
      const note = document.getElementById('cwNote'), whole = !note.offsetParent || note.scrollWidth <= note.clientWidth + 1;
      if (!fit || !apart) out.push('tabs too close'); if (!whole) out.push('strip line cut: ' + note.textContent);
      return [de.scrollWidth - de.clientWidth, out.slice(0, 4), head.every(Boolean), logo.width / logo.height > 3.2]; })()"""
    for w, h in ((320, 568), (360, 740), (390, 844), (430, 932), (768, 1024), (1024, 768), (1152, 720), (1280, 720), (1366, 768), (1536, 730), (1920, 1080)):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=w < 1100, is_mobile=w < 700); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
        if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Maximiliane Stoyanova-Mladenovic", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
        else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
        pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(700)
        pg.evaluate("(() => { const el = document.querySelector('.er [data-f=title]'); el.textContent = 'Sizes Check Draft'; el.dispatchEvent(new Event('input',{bubbles:true})); })()"); pg.wait_for_timeout(1900)
        for s in ("program", "feedback", "insights", "settings", "team", "share"):
            pg.click(f'#cwNav [data-s="{s}"]'); pg.wait_for_timeout(600)
            if s == "feedback" and pg.locator("[data-c=fbexample]").count(): pg.click("[data-c=fbexample]"); pg.wait_for_timeout(500)       # the whole report, with example numbers
            if s == "insights" and pg.locator("[data-c=insexample]").count(): pg.click("[data-c=insexample]"); pg.wait_for_timeout(500)
            o = pg.evaluate(OUT)
            if o[0] > 0 or o[1] or not o[2] or not o[3]: bad.append((w, "workspace", s, o))
            if s == "settings":                                                         # a button that waits for its second click has longer words
                pg.click("[data-c=import]"); pg.wait_for_timeout(250); o = pg.evaluate(OUT)
                if o[0] > 0 or o[1]: bad.append((w, "workspace", "settings, button waiting", o))
                pg.wait_for_timeout(5200)
            if s == "program":
                pg.click(".er >> nth=0 >> [data-c=delev]"); pg.wait_for_timeout(250); o = pg.evaluate(OUT)
                if o[0] > 0 or o[1]: bad.append((w, "workspace", "program, button waiting", o))
                pg.evaluate("(() => { const el = document.querySelector('.er [data-f=title]'); el.textContent = 'Sizes Check'; el.dispatchEvent(new Event('input',{bubbles:true})); })()"); pg.wait_for_timeout(400)
                pg.click("#cwDiscard"); pg.wait_for_timeout(250); o = pg.evaluate(OUT)
                pub = pg.evaluate("(() => { const r = document.getElementById('cwPublish').getBoundingClientRect(), d = document.getElementById('cwDiscard').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && d.left >= 0 && d.right <= r.left && r.bottom <= innerHeight + 1; })()")
                if o[0] > 0 or o[1] or not pub: bad.append((w, "workspace", "program, discard waiting", o, pub))
                pg.click("#cwDiscard"); pg.wait_for_timeout(700)
                pg.evaluate("(() => { const el = document.querySelector('.er [data-f=title]'); el.textContent = 'Sizes Check Draft'; el.dispatchEvent(new Event('input',{bubbles:true})); })()"); pg.wait_for_timeout(1900)
        pg.click('#cwNav [data-s="program"]'); pg.wait_for_timeout(400); pg.click("#cwDiscard"); pg.wait_for_timeout(250); pg.click("#cwDiscard"); pg.wait_for_timeout(900)
        c.close()
    br.close()
print("overflow problems:", len(bad)); [print(b) for b in bad[:25]]; print("page errors:", errs[:3])
print("ALL PASS" if not bad and not errs else "SOME CHECKS FAILED"); import sys; sys.exit(0 if not bad and not errs else 1)
