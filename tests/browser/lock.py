"""A phone belongs to its cruise. A guest phone that showed a cruise before its last day is tied to it. When that cruise is
over the phone shows "Thank you for sailing with us" and nothing of the next cruise. For 48 hours the page has one button,
Leave a review, and the review is filed under the guest's own cruise. After that: no button, no link. 30 days later the
phone is free again. New guests, early arrivals and team devices are not held back."""
import os, sys, json, tempfile, time
from playwright.sync_api import sync_playwright
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get("TC_AXE") or ""
MAGIC = "2026-12-05-magic"; K = "tc-daily-program-v6"; MINE = K + "-mine"
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:500]) if (extra != "" and not cond) else ""))
def until(pg, expr, ms=9000):
    end = time.time() + ms / 1000
    while time.time() < end:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        pg.wait_for_timeout(150)
    return False
STATE = """({closed: TC.closed, h1: ((document.querySelector('#p-program h1') || {}).innerText || '').replace(/\\s+/g, ' '), line: ((document.querySelector('.closedpg p') || {}).innerText || '').replace(/\\s+/g, ' '),
  tabs: getComputedStyle(document.querySelector('#tabs')).display, days: document.querySelectorAll('#track .day').length, text: document.querySelector('#app').innerText,
  acts: [...document.querySelectorAll('#p-program button, #p-program a')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.textContent.trim()),
  mine: JSON.parse(localStorage.getItem('tc-daily-program-v6-mine') || 'null'), kept: (() => { try { return JSON.parse(localStorage.getItem('tc-daily-program-v6')).program.sid || ''; } catch (e) { return ''; } })(),
  wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, bar: document.getElementById('install').classList.contains('on')})"""
MAGIC_MINE = {"sid": MAGIC, "a": "2026-12-05T12:00", "b": "2026-12-12T12:00", "n": 8, "port": "Nürnberg", "late": 0}
put = lambda pairs: "try { " + " ".join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(v if isinstance(v, str) else json.dumps(v))});" for k, v in pairs) + " } catch(e){}"
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; rq = p.request.new_context(); anon = p.request.new_context()
    server_at = lambda at: rq.get(B + "/__clock?at=" + at.replace("+", "%2B"))
    if rq.get(B + "/api/setup").json().get("needed"): rq.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: rq.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    def ctx(script=None, w=390, h=844):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=True, is_mobile=True)
        if script: c.add_init_script(script)
        return c
    def open_(c, at, path="/", cut=False):
        server_at(at); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.posts = []
        pg.on("request", lambda r: pg.posts.append(json.loads(r.post_data)) if r.method == "POST" and r.url.endswith("/api/feedback") else None)
        if cut: pg.route("**/api/**", lambda r: r.abort())
        pg.clock.install(time=at); pg.goto(B + path); until(pg, "!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(1300); return pg
    def move(pg, at, seconds=61): server_at(at); pg.clock.fast_forward(seconds * 1000); pg.wait_for_timeout(1900)
    rows = lambda sid: rq.get(B + "/api/feedback?sid=" + sid, headers=H).json().get("feedback", [])
    thanks = lambda s: s["closed"] and s["h1"] == "Thank you for sailing with us" and s["tabs"] == "none" and s["days"] == 0

    # ---------- the next cruise starts the minute this one ends ----------
    rq.put(B + "/api/cruises/" + MAGIC + "/times", headers=H, data=json.dumps({"from": "12:00", "until": "12:00"}))
    c = ctx(); pg = open_(c, "2026-12-08T09:00:00+01:00")
    nxt = pg.evaluate("(() => { const p = TC.sample(); p.sid = 'c-next'; p.title = 'Next Charter'; p.name = 'Next group'; p.start = '2026-12-12'; p.from = '12:00'; p.until = '12:00'; return p; })()")
    magic = pg.evaluate("JSON.parse(JSON.stringify(TC.program))"); s = pg.evaluate(STATE)
    ok("a guest phone that opens the app mid cruise is tied to that cruise", s["mine"] == MAGIC_MINE, s["mine"])
    r1 = rq.put(B + "/api/draft", headers=H, data=json.dumps({"sid": "c-next", "draft": nxt, "ver": 0})); r2 = rq.put(B + "/api/program", headers=H, data=json.dumps({"program": nxt, "base": 0, "summary": "Next cruise"}))
    ok("the next cruise is published for the day this one ends", r1.status == 200 and r2.status == 200, [r1.status, r2.text()[:200]])
    first_port = nxt["days"][0]["port"]; NOT_NEXT = lambda s: "Next Charter" not in s["text"] and first_port not in s["text"] and s["kept"] != "c-next"
    pg.close(); pg = open_(c, "2026-12-12T11:59:00+01:00"); s = pg.evaluate(STATE)
    ok("last day, 11:59 AM: the guest still sees the cruise", not s["closed"] and s["h1"] == "Today in Nürnberg", s)
    move(pg, "2026-12-12T12:00:05+01:00"); s = pg.evaluate(STATE)
    ok("12:00 PM, the next cruise starts: this phone says thank you, and shows nothing of the next cruise", thanks(s) and NOT_NEXT(s), s)
    ok("one button, Leave a review, and nothing else to tap", s["acts"] == ["Share your experience"] and s["line"] == "We would be delighted to hear about your journey.", [s["acts"], s["line"]])
    ok("no Team link, no 'get the app' bar, nothing off the screen", "Team" not in s["text"] and not s["bar"] and s["wide"] <= 0, s["text"][:200])
    pg.screenshot(path=SHOTS + "lock_thanks.png")
    if AXE:
        pg.add_script_tag(path=AXE); res = pg.evaluate("axe.run(document.querySelector('#app'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.length))")
        ok("the thank you page passes the accessibility check", res == [], res)
    pg.close(); pg = open_(c, "2026-12-12T15:00:00+01:00"); s = pg.evaluate(STATE)
    ok("opened again three hours later: still thank you, still nothing of the next cruise", thanks(s) and NOT_NEXT(s) and s["acts"] == ["Share your experience"], s)
    for _ in range(3): pg.clock.fast_forward(95000); pg.wait_for_timeout(700)
    s = pg.evaluate(STATE); ok("left open for five minutes while it keeps asking the server: it stays that way", thanks(s) and NOT_NEXT(s), s)
    pg.close(); pg = open_(c, "2026-12-12T16:00:00+01:00", cut=True); s = pg.evaluate(STATE)
    ok("without a connection: the same", thanks(s) and NOT_NEXT(s), s); pg.close()

    # ---------- the review after the cruise ----------
    pg = open_(c, "2026-12-13T09:00:00+01:00"); before_magic, before_next = len(rows(MAGIC)), len(rows("c-next"))
    pg.tap("[data-act=latefb]"); pg.wait_for_timeout(800)
    opts = pg.evaluate("[...document.querySelectorAll('#svQ')].map(b => b.textContent.trim())")
    ok("Leave a review: the survey opens with its first question", opts == ["How would you rate the cleanliness of your stateroom?"] and "QUESTION 1 OF 10" in pg.inner_text("#p-program").upper(), opts)
    ok("still nothing of the next cruise, and no tabs", (lambda s: s["tabs"] == "none" and NOT_NEXT(s) and s["wide"] <= 0)(pg.evaluate(STATE)))
    pg.evaluate("sv.step = 6; svSave(); svGo(6)"); pg.wait_for_timeout(500); pg.tap("#svBox .stars button:nth-child(5)"); pg.clock.fast_forward(1000); pg.wait_for_timeout(500); pg.tap("#svNext"); pg.wait_for_timeout(500); pg.fill("#svText", "A wonderful week. Thank you all."); pg.screenshot(path=SHOTS + "lock_review.png")
    for _ in range(2): pg.clock.fast_forward(95000); pg.wait_for_timeout(600)
    ok("while the guest writes, the page is left alone: the stars and the words stay", pg.evaluate("document.querySelector('#svText').value") == "A wonderful week. Thank you all." and pg.evaluate("sv.a[WHOLE]") == 5)
    pg.tap('#svNext'); pg.wait_for_timeout(500); pg.tap("[data-act=swho][data-v='0']"); pg.tap('[data-act="sendsv"]'); pg.wait_for_timeout(1500); s = pg.evaluate(STATE)
    f = pg.posts[0] if pg.posts else {}
    ok("Send: the review goes to the guest's own cruise, on its last day and port", len(pg.posts) == 1 and (f.get("sid"), f.get("day"), f.get("port"), f.get("rating"), f.get("kind"), f.get("text")) == (MAGIC, 8, "Nürnberg", 5, "survey", "A wonderful week. Thank you all."), pg.posts)
    ok("the team finds it under that cruise, and the next cruise has nothing", len(rows(MAGIC)) == before_magic + 1 and len(rows("c-next")) == before_next and rows(MAGIC)[0]["text"] == "A wonderful week. Thank you all.", [len(rows(MAGIC)), len(rows("c-next"))])
    ok("after sending: thank you, the review is with the team, and no button any more", thanks(s) and s["acts"] == [] and s["line"] == "Thank you. Your words are now with our team on board." and s["mine"]["late"] == 1, s)
    pg.close(); pg = open_(c, "2026-12-13T12:00:00+01:00"); s = pg.evaluate(STATE)
    ok("opened again: one review per phone, no button", thanks(s) and s["acts"] == [] and NOT_NEXT(s), s); c.close()

    # ---------- 48 hours, then nothing but the words ----------
    c = ctx(put([(MINE, MAGIC_MINE)])); pg = open_(c, "2026-12-14T11:30:00+01:00"); s = pg.evaluate(STATE)
    ok("47 and a half hours after the cruise: the button is still there", thanks(s) and s["acts"] == ["Share your experience"], s)
    pg.close(); pg = open_(c, "2026-12-14T12:30:00+01:00"); s = pg.evaluate(STATE)
    ok("after 48 hours: Thank you for sailing with us, and that is all. No button, no link, no next cruise", thanks(s) and s["acts"] == [] and s["line"] == "" and NOT_NEXT(s) and not s["bar"] and "Team" not in s["text"], s)
    pg.screenshot(path=SHOTS + "lock_after.png"); pg.close()
    pg = open_(c, "2026-12-14T11:50:00+01:00"); pg.tap("[data-act=latefb]"); pg.wait_for_timeout(600); pg.evaluate("sv.a[WHOLE] = 4; sv.step = 9; svSave(); svGo(9)"); pg.wait_for_timeout(500); pg.tap("[data-act=swho][data-v='0']"); move(pg, "2026-12-14T12:05:00+01:00", 900); pg.tap('[data-act="sendsv"]'); pg.wait_for_timeout(1200); s = pg.evaluate(STATE)
    ok("a review still open when the 48 hours end is not sent: the page goes back to thank you", pg.posts == [] and thanks(s) and s["acts"] == [], [pg.posts, s["acts"]]); c.close()
    # the server keeps the same rule
    server_at("2026-12-14T13:00:00+01:00"); post = lambda body: anon.post(B + "/api/feedback", headers=H, data=json.dumps(body)).status
    ms = lambda iso: int(time.mktime(time.strptime(iso, "%Y-%m-%dT%H:%M:%S")) * 1000) if False else None
    T = lambda y, mo, d, h: int(__import__("calendar").timegm((y, mo, d, h - 1, 0, 0)) * 1000)      # ship time (UTC+1 in December) to milliseconds
    ok("the server refuses a review of the ended cruise written after 48 hours", post({"rating": 5, "topic": "The whole cruise", "sid": MAGIC, "day": 8, "cid": "lock-late-0001", "ts": T(2026, 12, 14, 13)}) == 410)
    ok("...and one without a time, which counts as written now", post({"rating": 5, "topic": "The whole cruise", "sid": MAGIC, "day": 8, "cid": "lock-late-0002"}) == 410)
    ok("a rating written on board that only now finds a connection is still taken", post({"rating": 4, "topic": "Food and dining", "sid": MAGIC, "day": 6, "cid": "lock-late-0003", "ts": T(2026, 12, 10, 20)}) == 201)
    ok("a review written 30 hours after the cruise is taken", post({"rating": 5, "topic": "The whole cruise", "sid": MAGIC, "day": 8, "cid": "lock-late-0004", "ts": T(2026, 12, 13, 18)}) == 201)
    ok("the running cruise takes ratings as always", post({"rating": 5, "topic": "Food and dining", "sid": "c-next", "day": 2, "cid": "lock-next-0001", "ts": T(2026, 12, 14, 13)}) == 201)

    # ---------- who is not held back ----------
    c = ctx(); pg = open_(c, "2026-12-12T12:30:00+01:00"); s = pg.evaluate(STATE)
    ok("a new guest, a phone that never had the app: the new cruise, day one, and the phone is tied to it", not s["closed"] and s["h1"] == "Today in " + first_port and s["mine"] and s["mine"]["sid"] == "c-next", s); c.close()
    c = ctx(); pg = open_(c, "2026-12-12T11:30:00+01:00"); s = pg.evaluate(STATE)
    ok("a guest who arrives early and opens the app on the old cruise's last morning is not tied to it", not s["closed"] and s["h1"] == "Today in Nürnberg" and s["mine"] is None, s)
    move(pg, "2026-12-12T12:00:05+01:00", 1805); s = pg.evaluate(STATE)
    ok("...and at 12:00 PM gets the new cruise", not s["closed"] and s["h1"] == "Today in " + first_port and s["mine"] and s["mine"]["sid"] == "c-next", s); c.close()
    c = ctx(put([(MINE, MAGIC_MINE), ("tc-team", "1")])); pg = open_(c, "2026-12-12T13:00:00+01:00"); s = pg.evaluate(STATE)
    ok("a team device is never held back", not s["closed"] and s["h1"] == "Today in " + first_port, s); c.close()
    c = ctx(put([(MINE, MAGIC_MINE)])); pg = open_(c, "2026-12-13T10:00:00+01:00", path="/?as=2026-12-07T14:30"); s = pg.evaluate(STATE)
    ok("the demo link shows its moment on any phone", not s["closed"] and "Wertheim" in s["text"], s["h1"]); c.close()

    # ---------- phones from before this rule ----------
    kept = json.dumps({"program": magic, "feedback": []})
    c = ctx(put([(K, kept), (K + "-pulse-" + MAGIC, '{"done":1}')])); pg = open_(c, "2026-12-12T13:00:00+01:00"); s = pg.evaluate(STATE)
    ok("a phone from before the rule that answered the mid-cruise question counts as a guest of that cruise", thanks(s) and NOT_NEXT(s) and s["mine"] and s["mine"]["sid"] == MAGIC and s["acts"] == ["Share your experience"], s); c.close()
    c = ctx(put([(K, kept), (K + "-nudge-" + MAGIC, json.dumps({"n": 1, "at": T(2026, 12, 10, 19)}))])); pg = open_(c, "2026-12-12T13:00:00+01:00"); s = pg.evaluate(STATE)
    ok("...and so does one that was reminded of the review two days before the end", thanks(s) and NOT_NEXT(s), s); c.close()
    c = ctx(put([(K, kept), (K + "-nudge-" + MAGIC, json.dumps({"n": 1, "at": T(2026, 12, 12, 9)}))])); pg = open_(c, "2026-12-12T13:00:00+01:00"); s = pg.evaluate(STATE)
    ok("a phone that only has the old cruise from its last morning is not held back", not s["closed"] and s["h1"] == "Today in " + first_port, s); c.close()

    # ---------- a later cruise that starts before this one ends ----------
    rq.put(B + "/api/cruises/c-next/times", headers=H, data=json.dumps({"from": "10:00", "until": "12:00"}))
    c = ctx(put([(MINE, MAGIC_MINE)])); pg = open_(c, "2026-12-12T09:59:00+01:00"); s = pg.evaluate(STATE)
    ok("the next cruise is set to start at 10:00 AM, two hours before this one ends. 9:59 AM: the guest sees the own cruise", not s["closed"] and s["h1"] == "Today in Nürnberg", s)
    move(pg, "2026-12-12T10:00:05+01:00"); s = pg.evaluate(STATE)
    ok("10:00 AM: the guest's phone stays with its own cruise", not s["closed"] and s["h1"] == "Today in Nürnberg" and NOT_NEXT(s), s)
    pg.close(); pg = open_(c, "2026-12-12T10:30:00+01:00"); s = pg.evaluate(STATE)
    ok("opened again at 10:30 AM: still the own cruise, nothing of the next", not s["closed"] and s["h1"] == "Today in Nürnberg" and NOT_NEXT(s), s)
    move(pg, "2026-12-12T12:00:05+01:00", 5405); s = pg.evaluate(STATE)
    ok("12:00 PM: thank you", thanks(s) and NOT_NEXT(s), s); c.close()
    c = ctx(); pg = open_(c, "2026-12-12T10:30:00+01:00"); s = pg.evaluate(STATE)
    ok("a new guest at 10:30 AM gets the new cruise", not s["closed"] and s["h1"] == "Today in " + first_port, s); c.close()
    rq.put(B + "/api/cruises/c-next/times", headers=H, data=json.dumps({"from": "12:00", "until": "12:00"}))

    # ---------- the team replaces a running cruise by another one for the same days ----------
    c = ctx(put([(MINE, {"sid": "c-old", "a": "2026-12-05T12:00", "b": "2026-12-12T12:00", "n": 8, "port": "Nürnberg", "late": 0})])); pg = open_(c, "2026-12-08T10:00:00+01:00"); s = pg.evaluate(STATE)
    ok("a phone tied to a cruise that was replaced mid sailing follows to the one that runs now", not s["closed"] and s["h1"] == "Today in Würzburg" and s["mine"]["sid"] == MAGIC, s); c.close()

    # ---------- 30 days later the phone is free again ----------
    c = ctx(put([(MINE, MAGIC_MINE)])); pg = open_(c, "2027-01-10T10:00:00+01:00"); s = pg.evaluate(STATE)
    ok("29 days after the cruise: still thank you", thanks(s) and s["acts"] == [], s); pg.close()
    pg = open_(c, "2027-01-12T10:00:00+01:00"); s = pg.evaluate(STATE)
    ok("31 days after: the phone is free, the usual welcome page, and the tie is gone", s["closed"] and s["h1"] == "Welcome on board" and s["mine"] is None, s); c.close()

    # ---------- small phones, larger text, a laptop ----------
    for w, h in ((320, 640), (360, 740), (412, 915), (1366, 900)):
        c = ctx(put([(MINE, MAGIC_MINE)]), w, h); pg = open_(c, "2026-12-12T13:00:00+01:00"); s = pg.evaluate(STATE)
        ok(f"{w} px wide: the thank you page fits", thanks(s) and s["wide"] <= 0 and s["acts"] == ["Share your experience"], s)
        pg.tap("[data-act=latefb]") if w < 1000 else pg.click("[data-act=latefb]"); pg.wait_for_timeout(700)
        ok(f"{w} px wide: the review page fits", pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0 and pg.locator('#svNext').count() == 1)
        if w == 320: pg.screenshot(path=SHOTS + "lock_320.png", full_page=True)
        c.close()
    ok("no errors on any page", errs == [], errs[:5]); br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
