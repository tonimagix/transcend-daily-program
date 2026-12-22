"""After the cruise: two survey links for one cruise. The office makes them on the Share page and chooses until which day each is open.
The guest link opens the end of cruise survey of the app for a guest at home, also long after the 48 hours every phone has, and its
answers count in the KPI of the cruise. The client link opens a page of its own with the questions the office wrote, four at most.
Nothing is made, changed or closed by one click, and a closed link opens nothing."""
import os, json, subprocess, tempfile, urllib.parse
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True); AXE = os.environ.get("TC_AXE") or ""
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."); MAGIC, K = "2026-12-05-magic", "tc-daily-program-v6"; ON, HOME, LATER = "2026-12-08T13:20:00Z", "2026-12-16T10:00:00Z", "2027-02-02T10:00:00Z"
QS = [("How well did the cruise meet the goals of your event?", "stars"), ("How likely are you to charter with us again?", "ten"), ("What should we keep exactly as it was?", "words"), ("What should we do better next time?", "words")]
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:500]) if (extra != "" and not cond) else ""))
PROG = json.loads(subprocess.check_output(["node", "-e", "const w={};new Function('window','self',require('fs').readFileSync('site/program.js','utf8'))(w,w);console.log(JSON.stringify(w.TC_PROGRAM))"], cwd=ROOT))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; rq = p.request.new_context(); now = [ON]
    def at(t): now[0] = t; rq.get(B + "/__clock?at=" + t)
    at(ON); call = lambda m, path, d=None, who=None: getattr(who or rq, m)(B + "/api/" + path, headers=H, **({} if d is None else {"data": json.dumps(d)}))
    call("post", "setup", {"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}); call("post", "login", {"email": EMAIL, "password": PW}); call("put", "program", {"program": PROG, "base": 0, "summary": "t"})
    def person(name, role):
        c = call("post", "users", {"name": name, "email": name.lower() + "@test.com", "role": role, **({"ships": ["connect"]} if role == "ship" else {})}).json()["code"]; r = p.request.new_context(); call("post", "login", {"email": name.lower() + "@test.com", "password": c}, r); call("post", "password", {"current": c, "next": name.lower() + "-pass-2026"}, r); return r
    crew, boss2 = person("Carla", "ship"), person("Peter", "executive")
    def page(w=390, h=844, store=None, script=None, path=None):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=w < 1000, is_mobile=w < 1000, storage_state=store, reduced_motion="reduce")
        if script: c.add_init_script(script)
        pg = c.new_page(); pg.asked = []; pg.sent = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("request", lambda r: (pg.asked.append(r.url.replace(B, "")) if r.method == "GET" and "/api/" in r.url else pg.sent.append(json.loads(r.post_data)) if r.method == "POST" and "/api/" in r.url and r.post_data else None))
        pg.clock.set_system_time(now[0])
        if path: pg.goto(path if path.startswith("http") else B + path); pg.wait_for_timeout(2600)
        return pg
    asks = lambda pg: pg.locator("#svBox:visible").count() > 0      # the survey is on the screen
    app = lambda pg: pg.inner_text("#app").replace("\n", " "); wide = lambda pg: pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    links = lambda who=None: call("get", "links?sid=" + MAGIC, None, who).json(); rows = lambda: call("get", "feedback?sid=" + MAGIC).json()["feedback"]
    def answer(g):                                                            # the ten questions of the app, as a guest would
        for _ in range(14):
            if g.locator("#svBox").count() == 0: return
            if g.locator("#svBox .stars").count(): g.locator("#svBox .stars button").nth(4).click(); g.wait_for_timeout(700)
            elif g.locator("#svBox .nps").count(): g.locator(".nps button").nth(9).click(); g.wait_for_timeout(200); g.click("#svNext"); g.wait_for_timeout(500)
            elif g.locator("#svText").count(): g.fill("#svText", "A wonderful week."); g.click("#svNext"); g.wait_for_timeout(500)
            else: g.click('[data-act=swho][data-v="0"]'); g.click("#svNext"); g.wait_for_timeout(1600)
    # ---- a phone that was on board, long after the 48 hours: nothing to send, as before
    at(HOME); MINE = "try { localStorage.setItem(%s, %s); } catch(e){}" % (json.dumps(K + "-mine"), json.dumps(json.dumps({"sid": MAGIC, "a": "2026-12-05T12:00", "b": "2026-12-12T12:00", "n": 8, "port": "Nürnberg", "late": 0})))
    old = page(script=MINE, path="/"); ok("four days after the cruise, without a link: thank you, and no way to send a review", "Thank you for sailing with us" in app(old) and old.locator("[data-act=latefb]:visible").count() == 0 and not asks(old) and not any("r=" in x for x in old.asked), app(old)[:200])
    # ---- the office makes the two links
    pg = page(1440, 950, rq.storage_state(), path="/#crew"); nav = lambda k, w=pg: (w.evaluate(f"document.querySelector('[data-c=nav][data-s={k}]').click()"), w.wait_for_timeout(1100)); nav("share"); pg.wait_for_timeout(700); toast = lambda: pg.inner_text("#toast") if pg.locator("#toast").count() else pg.evaluate("(document.querySelector('.toast') || {}).textContent || ''")
    ok("the Share page has After the cruise, with nothing made yet", "After the cruise" in pg.inner_text("#cwMain").replace("\n", " ") and pg.locator("#lkGuest").count() == 0 and links()["guest"] is None)
    mk = lambda k: pg.locator(f"[data-c=lkmake][data-k={k}]"); mk("guest").click(); pg.wait_for_timeout(300); ok("no day chosen: nothing is made, the page says what is missing", links()["guest"] is None and mk("guest").inner_text().upper() == "CREATE THE GUEST LINK")
    pg.fill("#lk_gu", "2027-01-15"); mk("guest").click(); pg.wait_for_timeout(300); ok("one click makes nothing: it asks first", links()["guest"] is None and "AGAIN" in mk("guest").inner_text().upper()); mk("guest").click(); pg.wait_for_timeout(1400)
    gu = pg.input_value("#lkGuest"); key = links()["guest"]["key"]; ok("the second click makes the guest link", gu == f"{B}/?c={MAGIC}&r={key}" and len(key) == 24 and "Open until Friday, January 15, 2027." in pg.inner_text("#cwMain"), gu)
    ok("it can be sent by WhatsApp and by email, and saved as a code", urllib.parse.quote(gu, safe="") in pg.get_attribute("a[href^='https://wa.me/']", "href") and pg.get_attribute("a[href^='mailto:']", "href").endswith(urllib.parse.quote(gu, safe="")) and pg.locator(f"[data-c=saveqr][data-v='{gu}']").count() == 1)
    mk("client").click(); pg.wait_for_timeout(300); ok("a client survey without a question is not made", links()["client"] is None)
    for i, (q, t) in enumerate(QS): pg.fill(f"#lk_q{i}", q); pg.select_option(f"#lk_t{i}", t)
    nav("feedback"); nav("share"); pg.wait_for_timeout(500); ok("what was typed is still there after a look at another page", pg.input_value("#lk_q3") == QS[3][0] and pg.input_value("#lk_t1") == "ten")
    pg.fill("#lk_cl", "2027-01-31"); mk("client").click(); pg.wait_for_timeout(300); mk("client").click(); pg.wait_for_timeout(1400); cu = pg.input_value("#lkClient"); ck = links()["client"]["key"]
    ok("the client link is made, with the four questions as written", cu == f"{B}/client?k={ck}" and [(x["q"], x["t"]) for x in links()["client"]["questions"]] == QS and ck != key, cu); pg.screenshot(path=SHOTS + "after-share.png", full_page=True)
    if AXE: pg.add_script_tag(path=AXE); r = pg.evaluate("axe.run(document.querySelector('#cwMain'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.target).slice(0, 3)))"); ok("the Share page is accessible", r == [], r)
    # ---- the guest at home
    g = page(path=gu); ok("the guest link opens the survey by itself, with the question of the app", "QUESTION 1 OF 10" in app(g).upper() and "cleanliness" in app(g) and wide(g) <= 0, app(g)[:200]); g.screenshot(path=SHOTS + "after-guest.png")
    n0 = len(rows()); answer(g); sv = [x for x in g.sent if x.get("kind") == "survey"]; ok("sent as the survey of that cruise, with the key of the link", len(sv) == 1 and sv[0]["sid"] == MAGIC and sv[0]["rv"] == key and sv[0]["rating"] == 5 and sv[0]["recommend"] == 9, sv[:1])
    ok("the guest is thanked", "Thank you for sailing with us" in app(g) and "now with our team" in app(g), app(g)[:200]); fb = rows(); ok("it counts in the KPI of the cruise: the overall rating, the six areas and the recommend answer", len(fb) - n0 == 8 and sum(1 for f in fb if f["kind"] == "recommend") == 1, len(fb) - n0)
    g.sent.clear(); g.reload(); g.wait_for_timeout(2500); ok("opened again: thanked, not asked again", "Thank you for sailing with us" in app(g) and not asks(g) and not any(x.get("kind") for x in g.sent), g.sent)
    old.goto(gu); old.wait_for_timeout(2800); ok("the phone that was on board gets the survey through the link too", "QUESTION 1 OF 10" in app(old).upper(), app(old)[:160])
    DID = MINE + " try { localStorage.setItem(%s, '1'); } catch(e){}" % json.dumps(K + "-reviewed-" + MAGIC); x = page(script=DID, path=gu); ok("a guest who left the review on board is thanked, not asked a second time", not asks(x) and "Thank you for sailing with us" in app(x), app(x)[:160])
    n = page(path="/?c=" + MAGIC); ok("the plain link of the cruise opens no survey: only the survey link does", not asks(n) and n.locator("[data-act=latefb]:visible").count() == 0, app(n)[:160])
    for w, h in ((320, 568), (360, 740), (1440, 900)):
        x = page(w, h, path=gu); ok(f"{w}: the survey from the link fits the screen", "QUESTION 1 OF 10" in app(x).upper() and wide(x) <= 0)
    # ---- the client
    for w, h in ((360, 740), (412, 915), (1440, 900)):
        c = page(w, h, path=cu); t = c.inner_text("main").replace("\n", " "); ok(f"{w}: the client page shows the cruise and the four questions", all(q in t for q, _ in QS) and "Transcend Connect, December 5 to December 12, 2026" in t and wide(c) <= 0, t[:200])
        bx = [c.locator(s).first.bounding_box() for s in (".stars button", ".ten button", "#go")]; ok(f"{w}: stars, numbers and the button are large enough to tap", all(b["height"] >= 48 and b["width"] >= 28 for b in bx), bx)
        if AXE and w != 412: c.add_script_tag(path=AXE); r = c.evaluate("axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.target).slice(0, 3)))"); ok(f"{w}: the client page is accessible", r == [], r)
    c.screenshot(path=SHOTS + "after-client-desk.png", full_page=True); c = page(390, 844, path=cu); c.click("#go"); c.wait_for_timeout(300); ok("nothing answered: nothing is sent, and the page says so", "Please answer at least one question." in c.inner_text("#e") and c.sent == [])
    c.locator(".stars button").nth(4).click(); c.locator(".ten button").nth(9).click(); c.fill("#t2", "The crew."); c.reload(); c.wait_for_timeout(1500); ok("closed half way: the answers are still there", c.locator(".stars button.on").count() == 5 and c.input_value("#t2") == "The crew." and c.get_attribute(".ten button >> nth=9", "aria-pressed") == "true")
    c.fill("#t3", "<b>Earlier</b> boarding"); c.fill("#nm", "Dana Whitfield"); c.screenshot(path=SHOTS + "after-client.png", full_page=True); c.click("#go"); c.wait_for_timeout(1400); ok("sent, and thanked", "Thank you" in c.inner_text("main") and len(c.sent) == 1 and c.sent[0]["answers"] == [5, 9, "The crew.", "<b>Earlier</b> boarding"], c.sent)
    c.sent.clear(); c.reload(); c.wait_for_timeout(1300); ok("opened again: thanked, no second answer", "Thank you" in c.inner_text("main") and c.locator("#go").count() == 0)
    ok("the links at the bottom open the privacy page of the app", (c.click("footer a >> nth=0"), c.wait_for_timeout(2500), "Privacy" in c.inner_text("#dlg"))[-1])
    # ---- what the office sees
    nav("feedback"); pg.reload(); pg.wait_for_timeout(2800); nav("feedback"); pg.wait_for_timeout(1500); t = pg.inner_text(".cl-sv").replace("\n", " ") if pg.locator(".cl-sv").count() else ""
    ok("KPI: what the client answered, each question with its answer, apart from the guest numbers", all(q in t for q, _ in QS) and "5.0" in t and "9 of 10" in t and "Dana Whitfield" in t and "Not part of the guest numbers" in t, t[:400]); ok("words of the client are shown as words, never run as code", pg.locator(".cl-sv b:text-is('Earlier')").count() == 0 and "<b>Earlier</b> boarding" in t); pg.locator(".cl-sv").screenshot(path=SHOTS + "after-kpi.png")
    ex = page(1440, 950, boss2.storage_state(), path="/#crew"); ok("an executive sees the client survey too", ex.locator(".cl-sv").count() == 1)
    cw = page(1440, 950, crew.storage_state(), path="/#crew"); nav("share", cw); cw.wait_for_timeout(900); t = cw.inner_text("#cwMain"); ok("the ship team gets the guest link to hand on, cannot change it, and sees nothing of the client survey", cw.input_value("#lkGuest") == gu and cw.locator("[data-c=lkclose], [data-c=lkedit], [data-c=lkmake]").count() == 0 and "Client survey" not in t, t[-300:])
    nav("feedback", cw); cw.wait_for_timeout(1200); ok("nor on its Feedback page", cw.locator(".cl-sv").count() == 0 and "Dana" not in cw.inner_text("#cwMain"))
    # ---- a new last day, and the end of a link
    nav("share"); pg.wait_for_timeout(900); pg.click("[data-c=lkedit][data-k=guest]"); pg.fill("#lk_gu", "2027-01-20"); mk("guest").click(); pg.wait_for_timeout(300); mk("guest").click(); pg.wait_for_timeout(1300); ok("a new last day keeps the link that was already sent", links()["guest"]["key"] == key and links()["guest"]["until"] == "2027-01-20")
    at(LATER); x = page(path=gu); ok("after its last day the guest link opens no survey", not asks(x), app(x)[:160]); x = page(path=cu); ok("and the client page says that the survey is closed", "This survey is closed" in x.inner_text("main").replace("\n", " ") and x.locator("#go").count() == 0, x.inner_text("main")[:120])
    at(HOME); cl = lambda k: pg.locator(f"[data-c=lkclose][data-k={k}]"); cl("client").click(); pg.wait_for_timeout(300); ok("closing a link asks first", links()["client"] is not None); cl("client").click(); pg.wait_for_timeout(1300); ok("closed: the link is gone from the page", links()["client"] is None and pg.locator("#lkClient").count() == 0)
    x = page(path=cu); ok("the closed link opens nothing, and says so kindly", "This link is not known" in x.inner_text("main").replace("\n", " "), x.inner_text("main")[:120]); nav("feedback"); pg.wait_for_timeout(1300); ok("what the client answered stays on the KPI page", "Dana Whitfield" in pg.inner_text("#cwMain"))
    ok("no page errors", errs == [], errs); br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); raise SystemExit(0 if ok_all else 1)
