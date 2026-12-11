"""The assistant in the team workspace on the live site. The team attaches the ship's daily program for a day (Word, PDF
or a photo) and the assistant updates that day in the draft. The AI is a stand-in here: the server's answer is faked, so
what is tested is the workspace: the file is read here, the request carries its text, the edits land in the draft with an
Undo button, nothing is published by itself, and the assistant only shows when the site has an AI connection."""
import os, sys, json, tempfile, time
from playwright.sync_api import sync_playwright
import docx
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
TMP = tempfile.mkdtemp()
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

# the ship's daily program for one day, as a Word file
DOCX = os.path.join(TMP, "DAILY_PROGRAM_09.12.docx"); d = docx.Document(); d.add_paragraph("Wednesday 9 December 2026"); d.add_paragraph("KITZINGEN")
t = d.add_table(rows=2, cols=2); t.cell(0, 0).text = "07:30 – 09:30 AM"; t.cell(0, 1).text = "Breakfast · Riverstone Restaurant"; t.cell(1, 0).text = "07:00 PM"; t.cell(1, 1).text = "Gala Dinner · Riverstone Restaurant"; d.save(DOCX)
PNG = os.path.join(TMP, "program-photo.png")
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def ctx(ai=True, w=1366, h=900):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block"); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        if ai: c.route("**/api/workspace**", lambda r: (lambda resp: r.fulfill(status=resp.status, content_type="application/json", body=json.dumps({**resp.json(), "ai": True})))(r.fetch()))
        if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
        else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
        pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1500); return c, pg
    pg0 = br.new_page(); pg0.screenshot(path=PNG); pg0.close()     # any picture will do: it stands for a photo of the printed program

    # ---------- no AI connection: the assistant is not offered ----------
    c, pg = ctx(ai=False)
    ok("no AI connection on this site: the assistant bar is not shown", pg.evaluate("getComputedStyle(document.getElementById('cwAi')).display") == "none")
    c.close()

    # ---------- with the AI connection ----------
    c, pg = ctx()
    calls = []
    def fake(route, mode):
        b = json.loads(route.request.post_data); calls.append(b)
        if mode["m"] == "limit": return route.fulfill(status=429, content_type="application/json", body=json.dumps({"error": "The assistant has answered 150 times in the last 24 hours. That is the daily limit. Try again tomorrow."}))
        if mode["m"] == "down": return route.fulfill(status=502, content_type="application/json", body=json.dumps({"error": "The assistant did not answer this time. Please send it again."}))
        last = b["messages"][-1]["content"]; prog = json.loads(last.split("DRAFT PROGRAM (JSON):\n", 1)[1].split("\n\n", 1)[0])
        day = int(last.split("looking at day ", 1)[1].split(".", 1)[0]); evs = prog["days"][day - 1]["events"]
        mode["day"], mode["first"] = day, evs[0]
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"reply": "Updated day %d from the file.\nBreakfast is now in the Riverstone Restaurant. I added the Gala Dinner at 7:00 PM." % day,
            "ops": [{"op": "update_event", "id": evs[0]["id"], "set": {"title": "Breakfast from the file", "venue": "Riverstone Restaurant"}}, {"op": "add_event", "day": day, "event": {"t": "19:00", "e": "", "title": "Gala Dinner", "venue": "Riverstone Restaurant", "cat": "dining", "note": ""}}]}))
    mode = {"m": "ok"}; c.route("**/api/assist", lambda r: fake(r, mode))
    ok("with an AI connection: the assistant bar is shown", pg.evaluate("getComputedStyle(document.getElementById('cwAi')).display") != "none")
    ok("it says what it is for on the live site", pg.get_attribute("#aiText", "placeholder") == "Ask the assistant, or attach the program for this day")
    pg.click("#cwMain [data-c=dsel][data-i='4']"); pg.wait_for_timeout(600); pg.click("#aiText"); pg.wait_for_timeout(500)
    intro = pg.inner_text("#aiLog")
    ok("opened: it offers to update this day from a file, and says where a whole cruise comes in", "Update this day from a file" in intro and "A whole new cruise comes in through Cruises, Event Order." in intro, intro[:300])
    ok("nothing about Claude or a later step on the live site", "inside Claude" not in intro and "later step" not in intro)
    pg.set_input_files("#aiFile", DOCX); pg.wait_for_timeout(500)
    ok("the Word file is attached", "DAILY_PROGRAM_09.12.docx" in pg.inner_text("#aiFiles"))
    pg.click("[data-c=send]"); until(pg, "document.querySelectorAll('#aiLog .msg.a').length > 0")
    b = calls[-1]; last = b["messages"][-1]["content"]
    ok("the request asks to update the day being looked at, from the file", "REQUEST FROM THE TEAM:\nUpdate the day I am looking at from the attached file." in last and "looking at day 5." in last, last[-300:])
    ok("the text of the Word file goes with it, tables included", "DAILY_PROGRAM_09.12.docx" in last and "Gala Dinner" in last and "Riverstone Restaurant" in last and "KITZINGEN" in last)
    ok("the rules are not sent by the browser: the server keeps them", not any("You are the assistant inside the team workspace" in m["content"] for m in b["messages"]) and b["messages"][0]["role"] == "user", [m["content"][:60] for m in b["messages"]])
    ok("the ship's venues go with it", "Riverstone Restaurant" in b.get("venues", []))
    log = pg.inner_text("#aiLog")
    ok("the reply shows, with the list of changes made in the draft", "Updated day 5 from the file." in log and "changed in your draft" in log.lower() and "added Gala Dinner at 7:00 PM" in log, log[-400:])
    ok("the day in the editor shows the new event", until(pg, "[...document.querySelectorAll('#cwMain .er h3')].some(h => h.textContent === 'Gala Dinner')"))
    ok("the changed event shows its new title and venue", pg.evaluate("[...document.querySelectorAll('#cwMain .er')].some(r => r.querySelector('h3').textContent === 'Breakfast from the file' && r.querySelector('[data-f=venue]').value === 'Riverstone Restaurant')"))
    ok("nothing is published by itself: the draft has changes guests cannot see yet", "Changes not published" in pg.inner_text("#cwStatus"))
    pg.screenshot(path=SHOTS + "assist_done.png")
    pg.click("[data-c=undo]"); pg.wait_for_timeout(800)
    ok("Undo puts the day back as it was", not pg.evaluate("[...document.querySelectorAll('#cwMain .er h3')].some(h => h.textContent === 'Gala Dinner' || h.textContent === 'Breakfast from the file')") and "undone" in pg.inner_text("#aiLog").lower(), pg.inner_text("#aiLog")[-200:])
    # a photo of the printed program goes as a picture, made smaller first
    pg.set_input_files("#aiFile", PNG); pg.fill("#aiText", "Use this photo for this day"); pg.click("[data-c=send]"); until(pg, "document.querySelectorAll('#aiLog .msg.a').length > 1")
    b = calls[-1]
    ok("a photo goes as a picture with the request", len(b.get("images", [])) == 1 and b["images"][0]["type"] == "image/jpeg" and len(b["images"][0]["data"]) > 1000 and "Use this photo for this day" in b["messages"][-1]["content"])
    ok("the conversation goes with it, in turns", [m["role"] for m in b["messages"]] == ["user", "assistant", "user"], [m["role"] for m in b["messages"]])
    # the daily limit, and an answer that did not come: said in plain words
    mode["m"] = "limit"; pg.fill("#aiText", "Move dinner to 7:30 PM"); pg.click("[data-c=send]"); until(pg, "document.querySelectorAll('#aiLog .msg.a').length > 2")
    ok("the daily limit: the message from the server is shown", "daily limit" in pg.inner_text("#aiLog"))
    mode["m"] = "down"; pg.fill("#aiText", "Move dinner to 7:30 PM"); pg.click("[data-c=send]"); until(pg, "document.querySelectorAll('#aiLog .msg.a').length > 3")
    ok("no answer this time: it says to send it again", "Please send it again." in pg.inner_text("#aiLog"))
    c.close()

    # ---------- a phone ----------
    c, pg = ctx(w=390, h=844); pg.click("#aiText"); pg.wait_for_timeout(500)
    ok("on a phone the assistant fits the screen", pg.evaluate("(() => { const r = document.getElementById('cwAi').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()"))
    pg.screenshot(path=SHOTS + "assist_phone.png"); c.close()

    ok("no errors on any page", errs == [], errs[:5])
    br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
