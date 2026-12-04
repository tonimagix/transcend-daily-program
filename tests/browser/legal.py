"""Privacy, terms and disclaimer: the quiet line at the bottom of every page, the three pages behind it, and the rule that no gap reaches guests."""
import os, sys, json, re, tempfile
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
B = "http://localhost:8765"; ok_all = True
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:300]) if (extra != "" and not cond) else ""))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w, h, mob):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=mob, is_mobile=mob); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
        pg.clock.install(time="2026-12-08T09:05:00Z"); pg.goto(B + "/"); pg.wait_for_timeout(1500); return c, pg
    for w, h, mob in ((390, 844, True), (1366, 820, False)):
        c, pg = page(w, h, mob); tap = pg.tap if mob else pg.click
        # ---------- the line is at the bottom of every page ----------
        seen = []
        for t in ("program", "route", "feedback", "health"):
            tap(f'#tabs [data-t="{t}"]'); pg.wait_for_timeout(600)
            seen.append(pg.evaluate("""(() => { const f = document.querySelector('footer.legal'), bs = [...f.querySelectorAll('button')], v = document.getElementById('view');
                const last = f.getBoundingClientRect().bottom >= v.getBoundingClientRect().bottom - 2; scrollTo(0, document.documentElement.scrollHeight);
                const tabs = document.getElementById('tabs').getBoundingClientRect(), r = bs.map(b => b.getBoundingClientRect());
                return {labels: bs.map(b => b.textContent), last, tall: r.every(x => x.height >= 44), clear: innerWidth >= 1000 || r.every(x => x.bottom <= tabs.top + 1), inView: r.every(x => x.top >= 0 && x.bottom <= innerHeight)}; })()"""))
        ok(f"{w}: Privacy, Terms of use and Disclaimer stand at the bottom of all four pages, easy to tap and clear of the tab bar", all(s == {"labels": ["Privacy", "Terms of use", "Disclaimer"], "last": True, "tall": True, "clear": True, "inView": True} for s in seen), seen)
        # ---------- the two pages ----------
        for k, title, must in (("privacy", "Your privacy", ["What we do not collect", "What we do collect", "What stays on your phone", "Your rights"]), ("terms", "Terms of use", ["Times can change", "Ashore", "Your feedback", "Your cruise comes first"]), ("disclaimer", "A short disclaimer", ["Information, not a promise", "Places ashore", "Maps and other services", "Your health", "Responsibility"])):
            pg.evaluate("scrollTo(0, document.documentElement.scrollHeight)"); tap(f'footer.legal [data-k="{k}"]'); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(900)
            text = pg.inner_text("#dlg"); heads = pg.evaluate("[...document.querySelectorAll('#dlg .legaldoc h3')].map(h => h.textContent)")
            ok(f"{w} {k}: the page opens with its title and sections", pg.inner_text("#dlg h2").replace("\n", " ") == title and all(m in heads for m in must), [pg.inner_text("#dlg h2"), heads])
            ok(f"{w} {k}: nothing runs off the page", pg.evaluate("(() => { const d = document.getElementById('dlg'); return d.scrollWidth <= d.clientWidth; })()"))
            ok(f"{w} {k}: no dashes, and no names of the tools the app is built with", not re.search(r"[–—]", text) and not re.search(r"netlify|lovable|claude|anthropic|github|supabase", text, re.I), re.findall(r"[–—]|netlify|lovable|claude|anthropic|github|supabase", text, re.I)[:5])
            ok(f"{w} {k}: it says when it was last updated", "Last updated: December 4, 2026" in text)
            ok(f"{w} {k}: the general version names no company", not re.search(r"transcend", text, re.I), re.findall(r".{20}transcend.{20}", text, re.I)[:3])
            gaps = pg.evaluate("[...document.querySelectorAll('#dlg mark')].map(m => m.textContent)")
            if os.environ.get("TC_ALLOW_GAPS"): print(f"NOTE  {w} {k}: {len(gaps)} gaps still open: {sorted(set(gaps))}")
            else: ok(f"{w} {k}: RELEASE CHECK, no fact is missing (set TC_ALLOW_GAPS=1 to look at a draft)", not gaps, sorted(set(gaps)))
            pg.screenshot(path=SHOTS + f"legal-{k}-{w}.png")
            tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(500)
        c.close()
    # ---------- the smallest phone with larger text ----------
    c, pg = page(320, 640, True); pg.tap('[data-act="size"]'); pg.wait_for_timeout(300); pg.evaluate("scrollTo(0, document.documentElement.scrollHeight)"); pg.wait_for_timeout(200)
    fit = pg.evaluate("(() => { const bs = [...document.querySelectorAll('footer.legal button')].map(b => b.getBoundingClientRect()); return bs.length === 3 && bs.every(b => b.left >= 0 && b.right <= innerWidth && b.height >= 44) && bs.every((b, i) => !i || b.left >= bs[i - 1].right - 1 || b.top >= bs[i - 1].bottom - 1); })()")
    ok("320 wide, larger text: the three links fit on the screen and never overlap", fit)
    pg.tap('footer.legal [data-k="privacy"]'); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(700)
    ok("320 wide, larger text: the privacy page fits", pg.evaluate("(() => { const d = document.getElementById('dlg'); return d.scrollWidth <= d.clientWidth; })()"))
    c.close()
    print("page errors:", errs); ok("no script errors, nothing blocked by the page rules", not errs, errs[:3])
    br.close()
print("\nALL PASS" if ok_all else "\nSOME FAILED"); sys.exit(0 if ok_all else 1)
