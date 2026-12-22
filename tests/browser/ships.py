"""Several ships. Two cruises run at the same time, on two ships. A phone gets the cruise of its own ship: by the code on board, by the
name of the guest, or because the guest says it once. A phone that was on Connect stays there and asks for nothing new. The team
of one ship sees that ship only; the office chooses the ship first."""
import os, json, copy, subprocess, tempfile, time
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}; AT = "2026-12-08T13:20:00Z"
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True); AXE = os.environ.get("TC_AXE") or ""
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."); MAGIC, EVO, K = "2026-12-05-magic", "evolve-one", "tc-daily-program-v6"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:500]) if (extra != "" and not cond) else ""))
PROG = json.loads(subprocess.check_output(["node", "-e", "const w={};new Function('window','self',require('fs').readFileSync('site/program.js','utf8'))(w,w);console.log(JSON.stringify(w.TC_PROGRAM))"], cwd=ROOT))
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; rq = p.request.new_context(); rq.get(B + "/__clock?at=" + AT)
    call = lambda m, path, d=None: getattr(rq, m)(B + "/api/" + path, headers=H, **({} if d is None else {"data": json.dumps(d)}))
    call("post", "setup", {"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}); call("post", "login", {"email": EMAIL, "password": PW})
    ok("the Connect cruise is published", call("put", "program", {"program": PROG, "base": 0, "summary": "t"}).status == 200)
    def phone(path="/", w=390, h=844, script=None):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=True, is_mobile=True)
        if script: c.add_init_script(script)
        pg = c.new_page(); pg.asked = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("request", lambda r: pg.asked.append(r.url.replace(B, "")) if "/api/" in r.url else None)
        pg.clock.set_system_time(AT); pg.goto(B + path); pg.wait_for_timeout(2300); return pg
    app = lambda pg: pg.inner_text("#app"); foot = lambda pg: pg.locator(".foot .caps").first.inner_text().upper(); kept = lambda pg: pg.evaluate(f"JSON.parse(localStorage.getItem('{K}-ship') || 'null')")
    # ---- one ship sails: a guest phone asks exactly what it asked before, and keeps nothing new
    q = phone(); ok("one ship: no question, no new words, nothing new kept on the phone", "Würzburg" in app(q) and foot(q) == "TRANSCEND CONNECT" and kept(q) is None and not any("s=" in x for x in q.asked), [q.asked, kept(q)])
    ok("one ship: the page carries no brand at all", q.evaluate("[document.documentElement.className.includes('brand'), document.documentElement.getAttribute('style') || '', document.querySelector('#bar img').getAttribute('src'), document.title, document.querySelector('meta[name=theme-color]').content].join('|')") == "false||img/logo.png|Transcend Connect Daily Program|#F8E092")
    old = q                                                                 # this phone was on Connect before the second ship sailed
    # ---- the second ship
    e = copy.deepcopy(PROG); e.update(sid=EVO, title="Rhine Rhapsody", name="Harbor charter")
    for d in e["days"]: d["port"] = {"Würzburg": "Passau"}.get(d["port"], d["port"])
    call("put", "draft", {"sid": EVO, "ship": "evolve", "draft": e, "ver": 0}); ok("a cruise is published on Evolve while one runs on Connect", call("put", "program", {"program": e, "base": 0, "summary": "t"}).status == 200)
    old.reload(); old.wait_for_timeout(2000); ok("a phone that was on Connect stays there, without a question", "Würzburg" in app(old) and "select your ship" not in app(old) and foot(old) == "TRANSCEND CONNECT", app(old)[:200])
    q = phone(); t = app(q); ok("a new phone at the general address is asked for the ship, and sees no program before", "Please select your ship" in t and q.locator("[data-act=shippick]").all_inner_texts() == ["TRANSCEND CONNECT", "TRANSCEND EVOLVE"] and "Passau" not in t and "Würzburg" not in t, t[:300]); q.screenshot(path=SHOTS + "ship-choose.png")
    ok("no menu and no feedback button before the ship is known", q.evaluate("getComputedStyle(document.querySelector('#tabs')).display") == "none" and q.evaluate("getComputedStyle(document.querySelector('#askBtn')).display") == "none")
    if AXE: q.add_script_tag(path=AXE); r = q.evaluate("axe.run(document.querySelector('#app'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.length))"); ok("the ship page is accessible", r == [], r)
    q.click("[data-act=shippick] >> nth=1"); q.wait_for_timeout(1800); ok("one tap: the program of Evolve", "Passau" in app(q) and foot(q) == "TRANSCEND EVOLVE" and q.evaluate("getComputedStyle(document.querySelector('#tabs')).display") != "none", app(q)[:200])
    q.asked.clear(); q.reload(); q.wait_for_timeout(2000); ok("it is asked once: after that the phone knows its ship", "Passau" in app(q) and any("program?s=evolve" in x for x in q.asked) and "select your ship" not in app(q), q.asked)
    q = phone("/evolve"); ok("/evolve opens Evolve at once", q.url == B + "/?s=evolve" and "Passau" in app(q) and q.title() == "Transcend Evolve Daily Program", [q.url, q.title()]); ok("its home screen icon opens Evolve again", "s=evolve" in q.evaluate("document.querySelector('link[rel=manifest]').href") and "s=evolve" in q.request.get(q.evaluate("document.querySelector('link[rel=manifest]').href")).json()["start_url"])
    q = phone("/create"); ok("a ship without a cruise: the welcome page of that ship, no other cruise", "Welcome on board" in app(q).replace("\n", " ") and foot(q) == "TRANSCEND CREATE" and "Passau" not in app(q) and "Würzburg" not in app(q), app(q)[:200])
    q = phone("/?s=atlantis"); ok("an address with a wrong ship is the plain address", "Please select your ship" in app(q))
    for w, h in ((320, 568), (360, 740), (690, 829), (844, 390)):
        q = phone("/", w, h); ok(f"the ship page fits {w} x {h}", q.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0 and q.locator("[data-act=shippick]").first.bounding_box()["height"] >= 48)
    # ---- both ships with a guest list: the name finds the ship
    call("put", "guests?sid=" + MAGIC, {"list": [{"name": "Ann Smith", "room": "204"}, {"name": "Paul West", "room": "110"}]}); call("put", "guests?sid=" + EVO, {"list": [{"name": "John Smith", "room": "204"}, {"name": "Rosa Lind", "room": "311"}]})
    def sign(pg, room, name): f = pg.locator(".signform input"); f.nth(0).fill(room); f.nth(1).fill(name); pg.click(".signform .btn"); pg.wait_for_timeout(1500)
    q = phone(); ok("both with a guest list: the sign in page, no question about the ship", q.locator(".signform input").count() == 2 and "select your ship" not in app(q) and foot(q) == "TRANSCEND CRUISES", app(q)[:200])
    sign(q, "311", "Lind"); q.wait_for_timeout(900); ok("the guest of Evolve is on Evolve", "Passau" in app(q) and foot(q) == "TRANSCEND EVOLVE" and kept(q)["id"] == "evolve", app(q)[:200])
    q = phone(); sign(q, "204", "Smith"); ok("two guests with this name and stateroom, on two ships: the guest says which", "We found your details on more than one ship." in app(q) and q.locator("[data-act=signpick]").count() == 2, app(q)[:300]); q.locator("[data-act=signpick]", has_text="Evolve").click(); q.wait_for_timeout(2000); ok("and is on the right one", "Passau" in app(q) and "John" in app(q), app(q)[:200])
    q = phone("/evolve"); sign(q, "204", "Smith"); q.wait_for_timeout(800); ok("the code on board already says the ship: no question", "Passau" in app(q) and "John" in app(q), app(q)[:200])
    q.click("#askBtn"); q.wait_for_timeout(700); q.click("#dlg .stars button:nth-child(5)"); q.locator("#dlg .opts button", has_text="Food and dining").click(); q.click("[data-act=sendfb]"); q.wait_for_timeout(1500); rows = call("get", "feedback?sid=" + EVO).json()["feedback"]; ok("a rating from this phone is filed under the Evolve cruise, none under Connect", len(rows) == 1 and len(call("get", "feedback?sid=" + MAGIC).json()["feedback"]) == 0, len(rows))
    q = phone(); sign(q, "400", "crew"); ok("a crew member says the ship", q.locator("[data-act=shippick]").count() == 2, app(q)[:200]); q.click("[data-act=shippick] >> nth=1"); q.wait_for_timeout(2200); ok("and reads the program of that ship", "Passau" in app(q) and foot(q) == "TRANSCEND EVOLVE", app(q)[:200])
    # ---- the workspace
    def desk(store, w=1440, h=900): c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", storage_state=store); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.clock.set_system_time(AT); pg.goto(B + "/#crew"); pg.wait_for_timeout(2600); return pg
    pg = desk(rq.storage_state()); bar = lambda: pg.inner_text("#cwCruise").replace("\n", " "); nav = lambda k: (pg.evaluate(f"document.querySelector('[data-c=nav][data-s={k}]').click()"), pg.wait_for_timeout(900))
    ok("the office: the ship comes first, and Connect is open", pg.locator("[data-c2=ship] option").all_inner_texts() == ["Transcend Connect", "Transcend Evolve", "Transcend Create"] and "Christmas Spectacular" in bar() and "Harbor" not in bar(), bar())
    pg.select_option("[data-c2=ship]", "evolve"); pg.wait_for_timeout(1300); ok("another ship is chosen: its cruise opens", "Harbor charter" in bar() and "Christmas" not in bar() and "Passau" in pg.inner_text("#cwMain"), bar())
    nav("share"); ok("the share page has the link and the code of this ship", pg.locator("#cwMain input").first.input_value() == B + "/evolve" and pg.locator(".qr svg").count() == 1, pg.locator("#cwMain input").first.input_value())
    nav("feedback"); ok("the numbers of this ship only, and every ship with one click", pg.locator(".mx.sail tbody tr").count() == 1); pg.click("[data-c=fleet][data-v='1']"); pg.wait_for_timeout(400); ok("every ship: both cruises, each with its ship", pg.locator(".mx.sail tbody tr").count() == 2 and "Transcend Connect" in pg.inner_text(".mx.sail") and "Transcend Evolve" in pg.inner_text(".mx.sail"))
    pg.select_option("[data-c2=ship]", "create"); pg.wait_for_timeout(1300); ok("a ship without a cruise says so, and offers to add one", "No cruise on Transcend Create yet" in pg.inner_text("#cwMain").replace("\n", " ") and pg.locator("#cwMain [data-c=addcruise]").count() == 1); nav("program"); pg.click("#cwMain [data-c=addcruise]"); pg.wait_for_timeout(500)
    if pg.locator("#sfTitle").count() == 0: pg.click("#cwMain [data-c=addcruise]"); pg.wait_for_timeout(900)
    pg.fill("#sfTitle", "Maiden Voyage"); pg.wait_for_timeout(2200); w = call("get", "workspace?ship=create").json(); ok("the new cruise belongs to the ship that is open", [c["title"] or (c.get("name") or "") for c in w["cruises"]] == ["Maiden Voyage"] or len(w["cruises"]) == 1, w["cruises"]); ok("and to no other", len(call("get", "workspace?ship=connect").json()["cruises"]) == 1)
    nav("team"); pg.fill("#uName", "Emil Berg"); pg.fill("#uEmail", "emil@test.com"); pg.select_option("#uShip", "evolve"); pg.click("[data-c=uadd]"); pg.wait_for_timeout(250); pg.click("[data-c=uadd]"); pg.wait_for_timeout(1500); code = pg.inner_text(".cw-code").strip(); ok("a person is added for one ship", [u["ships"] for u in call("get", "users").json()["users"] if u["name"] == "Emil Berg"] == [["evolve"]])
    pg.keyboard.press("Escape"); pg.wait_for_timeout(600); pg.locator("tr", has_text="Emil Berg").locator("[data-c=uships]").click(); pg.wait_for_timeout(700); pg.click("#usOpts [data-v=connect]"); pg.click("[data-c=usgo]"); pg.wait_for_timeout(1200); ok("and later for two", [u["ships"] for u in call("get", "users").json()["users"] if u["name"] == "Emil Berg"] == [["connect", "evolve"]])
    ok("closing the window without saving changes nothing", (pg.locator("tr", has_text="Emil Berg").locator("[data-c=uships]").click(), pg.wait_for_timeout(600), pg.click("#usOpts [data-v=connect]"), pg.keyboard.press("Escape"), pg.wait_for_timeout(500), [u["ships"] for u in call("get", "users").json()["users"] if u["name"] == "Emil Berg"] == [["connect", "evolve"]])[-1])
    uid = [u["id"] for u in call("get", "users").json()["users"] if u["name"] == "Emil Berg"][0]; call("patch", "users/" + uid, {"ships": ["evolve"]}); em = p.request.new_context(); em.post(B + "/api/login", headers=H, data=json.dumps({"email": "emil@test.com", "password": code})); em.post(B + "/api/password", headers=H, data=json.dumps({"current": code, "next": "emil-pass-2026"}))
    pg = desk(em.storage_state()); ok("the team of one ship: no ship to choose, its own cruise, the name of the ship at the top", pg.locator("[data-c2=ship]").count() == 0 and "Harbor charter" in pg.inner_text("#cwCruise") and "EVOLVE" in pg.inner_text("#cwShip").upper(), pg.inner_text("#cwCruise"))
    ok("no page errors", errs == [], errs); br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); raise SystemExit(0 if ok_all else 1)
