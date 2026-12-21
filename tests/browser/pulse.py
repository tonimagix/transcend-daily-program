"""The mid-cruise question: "Are you enjoying your journey?", five faces, one tap. Asked once per phone on the middle day
of the cruise (or the day the team chose), and the day after for a phone that was not opened. Never twice, never on a
team device, never on the demo link, never on top of another sheet. The answers stand in the KPIs apart from the stars."""
import os, sys, json, re, tempfile, urllib.request
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get("TC_AXE") or ""
B = "http://localhost:8765"; ok_all = True; MAGIC = "2026-12-05-magic"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; STATE = "tc-daily-program-v6-pulse-" + MAGIC
ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
WORDS = ["Not at all", "Not really", "It is okay", "Yes", "Very much"]
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
get = lambda u: json.load(urllib.request.urlopen(B + u))
half = lambda x: int(x + 0.5)                       # rounded the way the page rounds: a half goes up
one = lambda x: f"{int(x * 10 + 0.5) / 10:.1f}"
FITS = """(() => { const bad = []; for (const e of document.querySelectorAll('#dlg, #dlg *')) { const r = e.getBoundingClientRect(); if (!r.width) continue;
  if (r.right > innerWidth + 0.5 || r.left < -0.5) bad.push(e.tagName + ' ' + e.className + ' ' + e.textContent.slice(0, 24)); } return bad; })()"""
ASKED = "!!document.querySelector('#dlg[open] .faces')"
SHEET = "(document.querySelector('#dlg[open]') || {innerText: ''}).innerText.replace(/\\s+/g, ' ').trim()"

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def page(w=390, h=844, at="2026-12-08T09:05:00Z", url="/", ua=None, before=None, routes=None, mob=True):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block", has_touch=mob, is_mobile=mob, timezone_id="Europe/Berlin", user_agent=ua, accept_downloads=True); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("blocked by the page rules: " + m.text[:200]) if ("Content Security Policy" in m.text or "Refused to" in m.text) else None)
        pg.posts = []; pg.on("request", lambda r: pg.posts.append(json.loads(r.post_data)) if r.method == "POST" and r.url.endswith("/api/feedback") else None)
        if before: c.add_init_script(before)
        for pat, fn in (routes or []): pg.route(pat, fn)
        pg.clock.install(time=at); pg.goto(B + url); pg.wait_for_timeout(1300); return c, pg
    def until(pg, js, ms=5000):
        for _ in range(ms // 100):
            if pg.evaluate(js): return True
            pg.wait_for_timeout(100)
        return False
    def comes(pg):      # the three seconds after the app opened pass: is the question there?
        pg.clock.fast_forward(3000); return until(pg, ASKED, 2500)
    def never(pg):      # the first look passes, and so does the next one a minute later: the question stays away
        pg.clock.fast_forward(3000); pg.wait_for_timeout(300); pg.clock.fast_forward(61000); pg.wait_for_timeout(400); return not pg.evaluate(ASKED)
    state = lambda pg: pg.evaluate(f"localStorage.getItem('{STATE}')")
    sent = lambda pg: [(b.get("kind"), b.get("rating"), b.get("text")) for b in pg.posts]

    # the team's side: one admin, signed in, to read what reached the server
    adm = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block", accept_downloads=True); ap = adm.new_page(); ap.on("pageerror", lambda e: errs.append(str(e)))
    if ap.request.get(B + "/api/setup").json().get("needed"): ap.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
    else: ap.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
    rows = lambda: [f for f in ap.request.get(B + "/api/feedback?sid=" + MAGIC).json()["feedback"] if f["kind"] == "pulse"]
    ok("the server lets the question through (no switch set)", "ask" not in get("/api/program"), get("/api/program").keys())

    # ---------- the middle day: the question comes by itself, once ----------
    c, pg = page(ua=ANDROID)
    ok("it does not jump at the guest the second the app opens", not pg.evaluate(ASKED) and not pg.evaluate("document.getElementById('dlg').open"))
    ok("a moment later it is there: day 4 of 8 is the middle day", comes(pg) and "day 4 of 8" in pg.inner_text("body").lower(), pg.evaluate(SHEET))
    pg.wait_for_timeout(700)
    t = pg.evaluate(SHEET)
    ok("it asks one thing, in plain words", "Are you enjoying your journey?" in t and "A single tap is all it takes, and your answer remains anonymous." in t, t)
    faces = pg.evaluate("[...document.querySelectorAll('#dlg .faces button')].map(b => [b.dataset.v, b.textContent.trim(), !!b.querySelector('svg'), Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height), Math.round(b.getBoundingClientRect().left)])")
    ok("five faces, each with its word, from Not at all on the left to Very much on the right", [f[:3] for f in faces] == [[str(i + 1), WORDS[i], True] for i in range(5)] and [f[5] for f in faces] == sorted(f[5] for f in faces), faces)
    ok("every face is easy to hit with a thumb", all(f[3] >= 56 and f[4] >= 100 for f in faces), faces)
    ok("the words under the faces are large enough for older eyes", pg.evaluate("parseFloat(getComputedStyle(document.querySelector('#dlg .faces span')).fontSize)") >= 15)
    ok("one way out, the Close button at the top: no second button for the same thing", pg.locator("#dlg .sh-top [data-act=close]").count() == 1 and pg.locator("#dlg .sh [data-act=close]").count() == 0 and "no, thank you" not in pg.evaluate(SHEET).lower())
    ok("no handle that invites a swipe", pg.evaluate("getComputedStyle(document.querySelector('#dlg .sh-top'), '::before').display") == "none")
    ok("nothing of it runs off the screen", not pg.evaluate(FITS), pg.evaluate(FITS))
    foc = pg.evaluate("(() => { const a = document.activeElement; return [a && a.id, getComputedStyle(a).outlineStyle, getComputedStyle(document.querySelector('#dlg .sh-top [data-act=close]')).outlineStyle]; })()")
    ok("the question has the focus, and no keyboard frame stands around Close", foc == ["dlgTitle", "none", "none"], foc)
    ok("the 'get the app' bar waits: the question comes instead of it, never under it", not pg.evaluate("document.getElementById('install').classList.contains('on')"))
    pg.screenshot(path=SHOTS + "pulse_question.png")
    if AXE:
        pg.add_script_tag(path=AXE); res = pg.evaluate("axe.run(document.querySelector('#dlg'), {runOnly: ['wcag2a', 'wcag2aa']}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.length))")
        ok("the sheet passes the accessibility check (contrast, names, structure)", res == [], res)
    n0 = len(rows())
    pg.tap("#dlg .faces button[data-v='5']"); pg.wait_for_timeout(900); t = pg.evaluate(SHEET)
    ok("one tap on Very much: thank you, and nothing more is asked", "Thank you" in t and "We are delighted you are enjoying your journey." in t and "faces" not in pg.evaluate("document.querySelector('#dlg').innerHTML") and pg.locator("#dlg textarea").count() == 0, t)
    ok("the answer went to the server once: the question, 5, day 4, the port, no words", until(pg, "true", 100) and len(pg.posts) == 1 and (pg.posts[0]["kind"], pg.posts[0]["rating"], pg.posts[0]["day"], pg.posts[0]["port"], pg.posts[0]["text"], pg.posts[0]["sid"]) == ("pulse", 5, 4, "Würzburg", "", MAGIC), pg.posts)
    ok("it carries no name, no stateroom, nothing about the guest", sorted(pg.posts[0].keys()) == ["cid", "day", "dev", "fp", "kind", "page", "port", "rating", "sid", "team", "text", "topic", "ts"], sorted(pg.posts[0].keys()))
    r = rows(); ok("the server has it as an answer to the mid-cruise question", len(r) == n0 + 1 and (r[0]["rating"], r[0]["topic"], r[0]["day"], r[0]["text"]) == (5, "Mid-cruise question", 4, ""), r[:1])
    # the recommend question comes with the thank you, once per phone
    ok("after the answer: would you recommend us, 0 to 10, on the same sheet", pg.locator("#dlg .reco .nps button").count() == 11 and "How likely are you to recommend Transcend to a friend?" in pg.evaluate(SHEET), pg.evaluate(SHEET))
    ok("...and it fits the phone", not pg.evaluate(FITS), pg.evaluate(FITS)); pg.screenshot(path=SHOTS + "pulse_reco.png")
    pg.tap("#dlg .reco .nps button[data-v='9']"); pg.wait_for_timeout(700)
    ok("a tap on 9: noted, and sent as the recommend answer", "Noted: 9 out of 10." in pg.evaluate(SHEET) and len(pg.posts) == 2 and (pg.posts[1]["kind"], pg.posts[1]["rating"]) == ("recommend", 9) and pg.locator("#dlg .nps").count() == 0, pg.posts[1:])
    ok("the sheet still closes only with its Close button", pg.locator("#dlg [data-act=close]").count() >= 1 and pg.evaluate("document.getElementById('dlg').open"))
    pg.screenshot(path=SHOTS + "pulse_thanks.png")
    pg.tap("#dlg .btn[data-act=close]"); pg.wait_for_timeout(700)
    ok("the phone remembers that it was answered", state(pg) == '{"done":1}', state(pg))
    pg.clock.fast_forward(1800); pg.wait_for_timeout(400)
    ok("now the 'get the app' bar may show", pg.evaluate("document.getElementById('install').classList.contains('on')"))
    pg.clock.fast_forward(61000); pg.wait_for_timeout(400)
    ok("it does not come back a minute later", not pg.evaluate(ASKED) and len(pg.posts) == 2)
    pg.reload(); pg.wait_for_timeout(1300)
    ok("it does not come back when the app is opened again", never(pg) and len(pg.posts) == 2)
    c.close()

    # ---------- a low answer: one optional line, and the team hears of it ----------
    c, pg = page(); comes(pg); pg.wait_for_timeout(600)
    pg.tap("#dlg .faces button[data-v='2']"); pg.wait_for_timeout(800); t = pg.evaluate(SHEET)
    ok("Not really: the app is sorry and asks what would help, in one line", "We are sorry to hear that" in t and "What can we do better?" in t and pg.locator("#dlg textarea#pulseText").count() == 1, t)
    ok("writing is a choice: Send and Skip stand side by side with it", pg.locator("#dlg [data-act=pulsesend]").count() == 1 and pg.locator("#dlg .btn[data-act=close]").inner_text().strip().lower() == "skip")
    ok("nothing is sent before the guest decides", pg.posts == [] and json.loads(state(pg))["p"] == 2, [pg.posts, state(pg)])
    ok("the second sheet fits the screen too", not pg.evaluate(FITS), pg.evaluate(FITS))
    pg.screenshot(path=SHOTS + "pulse_low.png")
    pg.fill("#pulseText", "  The room is a little cold at night.  "); pg.tap("#dlg [data-act=pulsesend]"); pg.wait_for_timeout(900); t = pg.evaluate(SHEET)
    ok("Send: the guest is thanked and reminded of the front desk", "Thank you" in t and "Our reception team is always here for you." in t, t)
    ok("one answer with its line, not two", sent(pg) == [("pulse", 2, "The room is a little cold at night.")], sent(pg))
    pg.tap("#dlg .btn[data-act=close]"); pg.wait_for_timeout(600); ok("answered: remembered, and nothing more is sent on closing", state(pg) == '{"done":1}' and len(pg.posts) == 1, [state(pg), sent(pg)])
    c.close()

    c, pg = page(); comes(pg); pg.wait_for_timeout(600)
    pg.tap("#dlg .faces button[data-v='3']"); pg.wait_for_timeout(800); t = pg.evaluate(SHEET)
    ok("It is okay: the same open line, with kinder words (nobody said anything was wrong)", "Thank you for telling us" in t and "sorry" not in t.lower() and pg.locator("#dlg textarea").count() == 1, t)
    pg.tap("#dlg .btn[data-act=close]"); pg.wait_for_timeout(900)
    ok("Skip: the answer is sent as it is, once, without words", sent(pg) == [("pulse", 3, "")] and state(pg) == '{"done":1}', [sent(pg), state(pg)])
    c.close()

    c, pg = page(); comes(pg); pg.wait_for_timeout(600)
    pg.tap("#dlg .faces button[data-v='1']"); pg.wait_for_timeout(800); pg.fill("#pulseText", "Half a sentence"); pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(900)
    ok("Close in the corner after a low answer: the answer still counts", [(k, r) for k, r, _ in sent(pg)] == [("pulse", 1)] and state(pg) == '{"done":1}', [sent(pg), state(pg)])
    c.close()

    # the app was shut between the tap and the line: the answer is on the phone and goes out the next time
    c, pg = page(before=f"try {{ if (!localStorage.getItem('{STATE}')) localStorage.setItem('{STATE}', JSON.stringify({{p: 2, ts: Date.now()}})); }} catch(e){{}}")
    pg.clock.fast_forward(3000); pg.wait_for_timeout(900)
    ok("a low answer whose sheet was lost is sent the next time the app opens, without asking again", sent(pg) == [("pulse", 2, "")] and state(pg) == '{"done":1}' and not pg.evaluate(ASKED), [sent(pg), state(pg)])
    c.close()

    # ---------- it closes only with its Close button ----------
    c, pg = page(); comes(pg); pg.wait_for_timeout(600)
    bar = pg.locator("#dlg .sh-top > span.caps").bounding_box(); x, y = bar["x"] + 20, bar["y"] + bar["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); [pg.mouse.move(x, y + k * 40) for k in range(1, 9)]; pg.mouse.up(); pg.wait_for_timeout(800)
    ok("a swipe down does not close it, and it stays where it was", pg.evaluate(ASKED) and pg.evaluate("document.getElementById('dlg').style.transform") in ("", "none") and state(pg) is None, pg.evaluate("document.getElementById('dlg').style.transform"))
    pg.mouse.click(195, 30); pg.wait_for_timeout(800)
    ok("a tap beside it (on the page behind) does not close it", pg.evaluate(ASKED) and state(pg) is None)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    ok("the back gesture or the Escape key does not close it", pg.evaluate(ASKED) and state(pg) is None and pg.posts == [])
    pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(800)
    ok("Close: nothing is sent, and the phone remembers", pg.posts == [] and state(pg) == '{"closed":2,"day":4}' and not pg.evaluate("document.getElementById('dlg').open"), [sent(pg), state(pg)])
    pg.reload(); pg.wait_for_timeout(1300); ok("after Close the question does not come back", never(pg) and pg.posts == [])
    c.close()
    # every other sheet still closes with a swipe and a tap beside it, as before
    c, pg = page(before=f"try {{ localStorage.setItem('{STATE}', '{{\"done\":1}}'); }} catch(e){{}}"); pg.tap("#dayBody .row"); pg.wait_for_timeout(900)
    pg.mouse.click(195, 30); pg.wait_for_timeout(800); ok("other sheets: a tap beside them still closes them", not pg.evaluate("document.getElementById('dlg').open"))
    pg.tap("#dayBody .row"); pg.wait_for_timeout(900); bar = pg.locator("#dlg .sh-top > span.caps").bounding_box(); x, y = bar["x"] + 20, bar["y"] + bar["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); [pg.mouse.move(x, y + k * 40) for k in range(1, 9)]; pg.mouse.up(); pg.wait_for_timeout(900)
    ok("other sheets: a swipe down still closes them", not pg.evaluate("document.getElementById('dlg').open"))
    c.close()
    # closed without an answer: on a cruise of 8 days the question lives 24 hours, so it does not come back
    closed = "try { localStorage.setItem('%s', '{\"closed\":2,\"day\":%d}'); } catch(e){}"
    c, pg = page(before=closed % (STATE, 4), at="2026-12-08T15:00:00Z"); ok("closed without an answer: not again on the same day", never(pg)); c.close()
    c, pg = page(before=closed % (STATE, 4), at="2026-12-09T09:05:00Z"); ok("...and not on the next day either: 24 hours on a cruise of this length", never(pg)); c.close()
    c, pg = page(before=closed % (STATE, 4), at="2026-12-10T09:05:00Z"); ok("...and not any more when the survey of the last days has begun", never(pg)); c.close()
    # a browser that closes it on its own (Android back, twice, without a tap): not again in this visit, but on the next one
    c, pg = page(); comes(pg); pg.wait_for_timeout(600); pg.evaluate("document.getElementById('dlg').close()"); pg.wait_for_timeout(600)
    ok("closed by the browser, not by the guest: nothing is saved", state(pg) is None and pg.posts == [])
    pg.clock.fast_forward(61000); pg.wait_for_timeout(500); ok("closed by the browser: it does not jump back in the same visit", not pg.evaluate(ASKED))
    pg.reload(); pg.wait_for_timeout(1300); ok("closed by the browser: it comes again on the next visit", comes(pg))
    c.close()
    # the first version also closed on a swipe: a phone that closed it then is asked once more. An answer stays an answer.
    c, pg = page(before=f"try {{ if (!sessionStorage.getItem('x')) {{ sessionStorage.setItem('x', '1'); localStorage.setItem('{STATE}', '{{\"closed\":1}}'); }} }} catch(e){{}}")
    ok("a phone that closed it with the first version is asked once more", comes(pg)); c.close()

    # ---------- which days ----------
    for at, day, want in (("2026-12-07T09:05:00Z", 3, False), ("2026-12-09T09:05:00Z", 5, False), ("2026-12-10T09:05:00Z", 6, False), ("2026-12-12T08:05:00Z", 8, False)):
        c, pg = page(at=at); got = comes(pg) if want else not never(pg)
        ok(f"day {day}: " + ("asked, for the phone that was not opened on day 4" if want else "not asked"), got == want and f"day {day} of 8" in pg.inner_text("body").lower(), pg.evaluate(SHEET)[:120])
        c.close()
    c, pg = page(at="2026-12-08T09:05:00Z"); comes(pg); pg.wait_for_timeout(500); pg.tap("#dlg .faces button[data-v='4']"); pg.wait_for_timeout(700); pg.tap("#dlg .btn[data-act=close]"); pg.wait_for_timeout(500)
    ok("Yes: thanked like Very much, sent once", sent(pg) == [("pulse", 4, "")])
    c.close()

    # ---------- where it never shows ----------
    c, pg = page(url="/?as=2026-12-07T14:30"); ok("the demo link never asks", never(pg) and pg.posts == []); c.close()
    c, pg = page(before="try { localStorage.setItem('tc-team', '1'); } catch(e){}"); ok("a phone of the team is not asked (it would count as a guest)", never(pg) and pg.posts == []); c.close()
    off = lambda route: route.fulfill(json={**route.fetch().json(), "ask": 0})
    c, pg = page(routes=[("**/api/program", off)]); ok("the server can switch the question off for every phone at once", never(pg) and pg.posts == [] and state(pg) is None, state(pg)); c.close()
    c, pg = page(routes=[("**/api/program", lambda route: route.abort())])
    ok("no connection to the ship's server: the question waits (it would have nowhere to go)", never(pg) and state(pg) is None); c.close()
    # another sheet is open: the question waits for it, and comes at the next look
    c, pg = page(); pg.tap("#dayBody .row"); pg.wait_for_timeout(700); held = pg.evaluate(SHEET)
    pg.clock.fast_forward(3000); pg.wait_for_timeout(500)
    ok("a sheet the guest opened stays: the question does not push it away", pg.evaluate("document.getElementById('dlg').open") and not pg.evaluate(ASKED) and pg.evaluate(SHEET) == held, pg.evaluate(SHEET)[:100])
    pg.tap("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(700); pg.clock.fast_forward(61000)
    ok("when that sheet is closed, the question comes at the next look", until(pg, ASKED, 2500) and state(pg) is None)
    c.close()
    # a browser that keeps nothing: answered is still answered for as long as the page is open
    c, pg = page(before="try { Storage.prototype.setItem = function(){ throw new Error('full'); }; } catch(e){}"); comes(pg); pg.wait_for_timeout(500)
    pg.tap("#dlg .faces button[data-v='4']"); pg.wait_for_timeout(700); pg.tap("#dlg .btn[data-act=close]"); pg.wait_for_timeout(600)
    pg.clock.fast_forward(61000); pg.wait_for_timeout(400); pg.clock.fast_forward(61000); pg.wait_for_timeout(400)
    ok("a phone that keeps nothing (private mode): the question is not asked a second time in the same visit", not pg.evaluate(ASKED) and sent(pg) == [("pulse", 4, "")] and state(pg) is None, [sent(pg), state(pg)])
    c.close()
    # before the cruise and after it: the welcome page, no question
    get("/__clock?at=2026-12-20T10:00:00%2B01:00")
    c, pg = page(at="2026-12-20T09:00:00Z"); ok("after the cruise (the welcome page): no question", never(pg) and pg.posts == [] and not pg.evaluate("document.getElementById('dlg').open")); c.close()
    get("/__clock?at=2026-12-08T09:00:00%2B01:00")

    # ---------- small phones and larger text ----------
    for w, h, name in ((320, 640, "a small phone"), (360, 740, "a narrow phone")):
        c, pg = page(w, h); comes(pg); pg.wait_for_timeout(700)
        lay = pg.evaluate("(() => { const b = [...document.querySelectorAll('#dlg .faces button')].map(e => e.getBoundingClientRect()), d = document.getElementById('dlg'); return {rows: b.every((r, i) => !i || r.top >= b[i-1].bottom - 1 || r.bottom <= b[i-1].top + 1), minH: Math.min(...b.map(r => r.height)), minW: Math.min(...b.map(r => r.width)), first: document.querySelector('#dlg .faces button').getBoundingClientRect().top > [...document.querySelectorAll('#dlg .faces button')].at(-1).getBoundingClientRect().top, font: parseFloat(getComputedStyle(document.querySelector('#dlg .faces span')).fontSize), reach: d.scrollHeight <= d.clientHeight + 1 || getComputedStyle(d).overflowY !== 'visible'}; })()")
        ok(f"{name} ({w} px): nothing runs off the screen, every face can be reached", not pg.evaluate(FITS) and lay["reach"] and lay["minH"] >= 56 and lay["minW"] >= 44, [pg.evaluate(FITS), lay])
        if w == 320: ok("a small phone: the faces stand as five rows, Very much on top, in large type", lay["rows"] and lay["first"] and lay["font"] >= 17, lay); pg.screenshot(path=SHOTS + "pulse_320.png")
        c.close()
    c, pg = page(before="try { localStorage.setItem('tc-big', '1'); } catch(e){}"); pg.wait_for_timeout(200)
    if not pg.evaluate("document.documentElement.hasAttribute('data-big')"): pg.tap(".bar button"); pg.wait_for_timeout(500)
    comes(pg); pg.wait_for_timeout(700)
    lay = pg.evaluate("(() => { const b = [...document.querySelectorAll('#dlg .faces button')].map(e => e.getBoundingClientRect()); return {big: document.documentElement.hasAttribute('data-big'), rows: b.every((r, i) => !i || r.bottom <= b[i-1].top + 1), font: parseFloat(getComputedStyle(document.querySelector('#dlg .faces span')).fontSize)}; })()")
    ok("larger text: five rows with large words, nothing off the screen", lay["big"] and lay["rows"] and lay["font"] >= 17 and not pg.evaluate(FITS), [lay, pg.evaluate(FITS)])
    pg.screenshot(path=SHOTS + "pulse_big.png"); c.close()

    # ---------- no network at the moment of the tap ----------
    c, pg = page(); comes(pg); pg.wait_for_timeout(600); c.set_offline(True)
    pg.tap("#dlg .faces button[data-v='5']"); pg.wait_for_timeout(900)
    ok("no Wi-Fi at that moment: the guest is thanked all the same, and the answer waits on the phone", "Thank you" in pg.evaluate(SHEET) and state(pg) == '{"done":1}' and pg.evaluate("JSON.parse(localStorage.getItem('tc-daily-program-v6-outbox') || '[]').filter(f => f.kind === 'pulse').length") == 1, pg.evaluate("Object.keys(localStorage)"))
    before = len(rows()); c.set_offline(False); pg.evaluate("window.dispatchEvent(new Event('online'))"); pg.wait_for_timeout(600); pg.clock.fast_forward(95000); pg.wait_for_timeout(1200)
    ok("back in reach: it is sent, once", len(rows()) == before + 1 and pg.evaluate("JSON.parse(localStorage.getItem('tc-daily-program-v6-outbox') || '[]').length") == 0, [len(rows()), before])
    c.close()

    # ---------- the team's side: the KPIs ----------
    g = br.new_context().request
    for i, (r, t, x) in enumerate([(5, "Food and dining", "Lovely dinner"), (4, "Service and crew", ""), (5, "Entertainment", "Great show")]):
        g.post(B + "/api/feedback", headers=H, data=json.dumps({"rating": r, "topic": t, "text": x, "day": 3, "sid": MAGIC, "cid": f"pulse-star-{i:04d}"}))
    R = rows(); n = len(R); avg = sum(f["rating"] for f in R) / n; happy = half(sum(1 for f in R if f["rating"] >= 4) / n * 100); lowN = sum(1 for f in R if f["rating"] <= 2)
    ap.goto(B + "/#crew"); ap.wait_for_selector("body.crewmode", timeout=9000); ap.wait_for_timeout(1200)
    ok("the menu counts a low answer as an open follow up", f"({lowN})" in ap.inner_text("#cwNav [data-s=feedback]"), ap.inner_text("#cwNav [data-s=feedback]"))
    ap.click("#cwNav [data-s=feedback]"); ap.wait_for_timeout(1200)
    blk = ap.evaluate("(() => { const b = document.querySelector('.rp-pulse'); if (!b) return null; const t = e => e.textContent.replace(/\\s+/g, ' ').trim(); return {facts: [...b.querySelectorAll('dl.facts > div')].map(d => [t(d.querySelector('dt')), t(d.querySelector('dd'))]), bars: [...b.querySelectorAll('.bl')].map(x => [t(x.querySelector('span')), t(x.querySelector('em'))]), text: t(b)}; })()")
    dist = {r: sum(1 for f in R if f["rating"] == r) for r in range(1, 6)}
    ok("KPIs: the question has its own block, with the average, the share of Yes or Very much, and how many answered", blk and blk["facts"] == [["Average answer", f"{one(avg)}of 5"], ["Yes or very much", f"{happy}%"], ["Answers", f"{n}of 53 guests"]], blk and blk["facts"])
    ok("KPIs: it says what was asked, and on which day", blk and '"Are you enjoying your journey?" Asked on every guest phone on day 4, Würzburg.' in blk["text"], blk and blk["text"][:200])
    ok("KPIs: how guests answered, from Very much down to Not at all", blk and blk["bars"] == [[WORDS[r - 1], f"{dist[r]}{half(dist[r] / n * 100)}%"] for r in (5, 4, 3, 2, 1)], blk and blk["bars"])
    star = dict(ap.evaluate("[...document.querySelectorAll('.rp > dl.facts.five > div')].map(d => [d.querySelector('dt').childNodes[0].textContent.trim(), d.querySelector('dd').childNodes[0].textContent.trim()])"))
    ok("KPIs: the star numbers are the star ratings alone (3 ratings, 4.7, 100%)", (star.get("Ratings received"), star.get("Average rating"), star.get("Satisfaction")) == ("3", "4.7", "100%"), star)
    ok("KPIs: open follow ups count the low answers", star.get("Open follow ups") == str(lowN), star)
    comb = ap.evaluate("[...document.querySelectorAll('.rp > dl.facts.rp-combined > div')].map(d => [d.querySelector('dt').textContent.trim(), d.querySelector('dd').childNodes[0].textContent.trim(), d.querySelector('dd small').textContent.trim()])")
    ok("KPIs: star ratings, the mid-cruise question and the two combined stand side by side", comb == [["Quick feedback", "4.7", "3 ratings"], ["Mid-cruise question", one(avg), f"{n} answers"], ["End of cruise survey", "n/a", "0 guests"], ["Combined result", one((14 + sum(f["rating"] for f in R)) / (3 + n)), f"of 5, from {3 + n} answers"]], comb)
    fu = ap.locator(".q", has_text="The room is a little cold at night.").first
    ok("KPIs: a low answer stands under Follow up, with its words and what it was", fu.count() == 1 and "2 of 5" in fu.inner_text().lower() and "mid-cruise question, not really" in fu.inner_text().lower() and "day 4, würzburg" in fu.inner_text().lower(), fu.inner_text() if fu.count() else "")
    ok("KPIs: the lede says what is waiting", f"{lowN} low answers are waiting for follow up." in ap.inner_text(".rp-lede"), ap.inner_text(".rp-lede"))
    ap.screenshot(path=SHOTS + "pulse_kpis.png", full_page=True)
    fu.locator("[data-c=fbdone]").click(); ap.wait_for_timeout(600); ap.fill("#fuNote", "Heating checked, extra blanket brought"); ap.click("[data-c=fbsave]"); ap.wait_for_timeout(1300)
    fu = ap.locator(".q", has_text="The room is a little cold at night.").first
    ok("KPIs: it is marked as handled like a low rating", "Handled by Probe Admin" in fu.inner_text() and "Heating checked" in fu.inner_text() and f"({lowN - 1})" in ap.inner_text("#cwNav [data-s=feedback]"), fu.inner_text())
    cmp_ = ap.evaluate("(() => { const t = document.querySelector('table.sail'); if (!t) return null; return {heads: [...t.querySelectorAll('thead th')].map(h => h.textContent.trim()), mid: (t.querySelector('tbody td[data-l=\"Mid-cruise\"]') || {}).textContent}; })()")
    ok("cruise by cruise: a Mid-cruise column with the average answer", cmp_ and "Mid-cruise" in cmp_["heads"] and cmp_["heads"].index("Mid-cruise") == cmp_["heads"].index("Satisfied") + 1 and cmp_["mid"].strip() == one(avg), cmp_)
    ok("the KPIs page is not wider than the screen", ap.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0)
    with ap.expect_download() as dl: ap.click("[data-c=fbcsv]")
    xs = [[c.value for c in r] for r in __import__("openpyxl").load_workbook(__import__("shutil").copy(dl.value.path(), __import__("tempfile").gettempdir() + "/tc-fb-pulse.xlsx")).active.iter_rows(min_row=7)]
    ok("the spreadsheet names the answers for what they are", sum(r[2] == "Enjoying the cruise, 1 to 5" for r in xs) == n and sum(r[2] == "Stars, 1 to 5" for r in xs) == 3 and any(r[4] == "Mid-cruise question" for r in xs), xs[:3])
    made = ap.request.post(B + "/api/reports", headers=H, data=json.dumps({"sid": MAGIC, "kind": "feedback"}))
    ok("the official report is made with the answers in it", made.status == 201 and made.json()["report"]["bytes"] > 20000, made.status)
    ap.set_viewport_size({"width": 390, "height": 844}); ap.wait_for_timeout(700)
    ok("the KPIs on a phone: the block fits", ap.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0 and ap.evaluate("(() => { const r = document.querySelector('.rp-pulse').getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; })()"))
    ap.set_viewport_size({"width": 1366, "height": 900}); ap.wait_for_timeout(500)

    # ---------- the team's side: the day, and off ----------
    ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(1000)
    opts = ap.evaluate("[...document.querySelectorAll('#sfPulse option')].map(o => [o.value, o.textContent.trim(), o.selected])")
    ok("cruise settings: the day of the question, the middle day by itself", opts[0] == ["", "The middle day, day 4", True] and [o[0] for o in opts[1:]] == [str(i) for i in range(1, 9)] + ["0"] and opts[5][1] == "Day 5, Kitzingen" and opts[-1][1] == "Do not ask", opts)
    ok("cruise settings: it says in one line what the question is", "Are you enjoying your journey?" in ap.inner_text(".field:has(#sfPulse)") and ap.locator("label[for=sfPulse]").inner_text().strip().lower() == "mid-cruise question")
    ap.select_option("#sfPulse", "5"); ap.wait_for_timeout(1900); ap.click("#cwPublish"); ap.wait_for_timeout(800); sheet = ap.inner_text("#dlg")
    ok("another day is a change like any other: the publish sheet names it", "The mid-cruise question is asked on day 5" in sheet, sheet[:500])
    ap.click("[data-c=publishgo]"); ap.wait_for_timeout(1500)
    ok("published: the program carries the day", get("/api/program")["program"].get("pulse") == 5, get("/api/program")["program"].get("pulse"))
    c, pg = page(at="2026-12-08T09:05:00Z"); ok("the day was moved to day 5: day 4 no longer asks", never(pg)); c.close()
    c, pg = page(at="2026-12-09T09:05:00Z"); ok("day 5 asks", comes(pg)); c.close()
    c, pg = page(at="2026-12-10T09:05:00Z"); ok("and day 6 does not: one day only", never(pg)); c.close()
    span = pg0.evaluate("[4, 7, 8, 9, 10, 11, 12, 14, 21].map(n => { const p = {days: Array.from({length: n}, () => ({}))}; return [n, TC.pulseDay(p), TC.pulseEnd(p)]; })") if (pg0 := page(at="2026-12-08T09:05:00Z")[1]) else None
    ok("how long it is asked: one day up to 8 days, two days from 9, three days from 12, never more", span == [[4, 2, 2], [7, 4, 4], [8, 4, 4], [9, 5, 6], [10, 5, 6], [11, 6, 7], [12, 6, 8], [14, 7, 9], [21, 11, 13]], span); pg0.context.close()
    ap.reload(); ap.wait_for_selector("body.crewmode", timeout=9000); ap.wait_for_timeout(1200); ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(1000)
    ok("cruise settings: the chosen day is still chosen after a reload", ap.evaluate("document.getElementById('sfPulse').value") == "5")
    ap.select_option("#sfPulse", "7"); ap.wait_for_timeout(1900); ap.click("#cwPublish"); ap.wait_for_timeout(800); ap.click("[data-c=publishgo]"); ap.wait_for_timeout(1500)
    c, pg = page(at="2026-12-11T09:05:00Z"); ok("the day before the last: asked there when the team sets it", comes(pg)); c.close()
    c, pg = page(at="2026-12-12T08:05:00Z"); ok("the last morning is never asked: guests are leaving", never(pg)); c.close()
    ap.select_option("#sfPulse", "0"); ap.wait_for_timeout(1900); ap.click("#cwPublish"); ap.wait_for_timeout(800); sheet = ap.inner_text("#dlg")
    ok("Do not ask: the publish sheet says the question is switched off", "The mid-cruise question is switched off" in sheet, sheet[:500])
    ap.click("[data-c=publishgo]"); ap.wait_for_timeout(1500)
    for at in ("2026-12-08T09:05:00Z", "2026-12-09T09:05:00Z", "2026-12-11T09:05:00Z"):
        c, pg = page(at=at); ok(f"switched off for this cruise: nobody is asked ({at[:10]})", never(pg) and pg.posts == []); c.close()
    ap.click("#cwNav [data-s=feedback]"); ap.wait_for_timeout(1200)
    ok("switched off: the answers that came before stay on the KPIs page", ap.locator(".rp-pulse").count() == 1 and "average answer" in ap.inner_text(".rp-pulse").lower())
    ap.click("#cwNav [data-s=settings]"); ap.wait_for_timeout(900); ap.select_option("#sfPulse", ""); ap.wait_for_timeout(1900); ap.click("#cwPublish"); ap.wait_for_timeout(800); sheet = ap.inner_text("#dlg")
    ok("back to the middle day: the publish sheet says day 4", "The mid-cruise question is asked on day 4" in sheet, sheet[:500])
    ap.click("[data-c=publishgo]"); ap.wait_for_timeout(1500)
    ok("published without a day: the program carries none, the app takes the middle", "pulse" not in get("/api/program")["program"])
    c, pg = page(at="2026-12-08T09:05:00Z"); ok("and day 4 asks again", comes(pg)); c.close()

    ok("no errors on any page", errs == [], errs[:5])
    br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
