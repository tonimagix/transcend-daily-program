"""The assistant in the team workspace on the live site. It works in steps: the server says what to do, the workspace does it
on the open draft and reports back. The AI is a stand-in here with a written script for each request, so what is tested is
everything the workspace does with the steps: changes on many days, files, ship location, city pages, the cards that need a
click, Undo, other cruises, a lost connection. Nothing is ever published by itself."""
import os, sys, json, tempfile, time
from playwright.sync_api import sync_playwright
import docx, openpyxl
B = "http://localhost:8765"; ok_all = True; EMAIL, PW = "probe@transcendcruises.com", "probe-pass-2026"; H = {"x-tc": "1", "origin": B, "content-type": "application/json"}
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
TMP = tempfile.mkdtemp()
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:700]) if (extra != "" and not cond) else ""))
def until(pg, expr, ms=12000):
    end = time.time() + ms / 1000
    while time.time() < end:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        pg.wait_for_timeout(120)
    return False

DOCX = os.path.join(TMP, "DAILY_PROGRAM_09.12.docx"); d = docx.Document(); d.add_paragraph("Wednesday 9 December 2026"); d.add_paragraph("KITZINGEN")
t = d.add_table(rows=1, cols=2); t.cell(0, 0).text = "07:00 PM"; t.cell(0, 1).text = "Gala Dinner · Riverstone Restaurant"; d.save(DOCX)
XLSX = os.path.join(TMP, "Cruise plan.xlsx"); w = openpyxl.Workbook(); w.active.title = "Plan A"
for i in range(900): w.active.append([f"Row {i}", "10:00", "Something on the program of this cruise"])
s2 = w.create_sheet("Plan B"); s2.append(["21:30", "Moonlight Serenade", "Vine Lounge"]); s3 = w.create_sheet("Rooming List"); s3.append(["Secretname Guestperson", "301"]); w.save(XLSX)
PNG = os.path.join(TMP, "program-photo.png")
T = lambda name, inp, i="t1": {"type": "tool_use", "id": i, "name": name, "input": inp}
SAYS = lambda t: {"content": [{"type": "text", "text": t}], "calls": 0}
DOES = lambda *c: {"content": [{"type": "thinking", "thinking": "", "signature": "sig"}, *c], "calls": len(c)}

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def ctx(ai=True, w=1366, h=900):
        c = br.new_context(viewport={"width": w, "height": h}, service_workers="block"); pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
        if ai: c.route("**/api/workspace**", lambda r: (lambda resp: r.fulfill(status=resp.status, content_type="application/json", body=json.dumps({**resp.json(), "ai": True})))(r.fetch()))
        if pg.request.get(B + "/api/setup").json().get("needed"): pg.request.post(B + "/api/setup", headers=H, data=json.dumps({"name": "Probe Admin", "email": EMAIL, "password": PW, "code": "LOCAL-SETUP"}))
        else: pg.request.post(B + "/api/login", headers=H, data=json.dumps({"email": EMAIL, "password": PW}))
        pg.goto(B + "/#crew"); pg.wait_for_selector("body.crewmode", timeout=9000); pg.wait_for_timeout(1500); return c, pg
    pg0 = br.new_page(); pg0.screenshot(path=PNG); pg0.close()
    c, pg = ctx(ai=False); ok("no AI connection on this site: the assistant bar is not shown", pg.evaluate("getComputedStyle(document.getElementById('cwAi')).display") == "none"); c.close()

    c, pg = ctx(); calls, script = [], []
    def fake(route):
        b = json.loads(route.request.post_data); calls.append(b); x = script.pop(0) if script else SAYS("Nothing left in the script.")
        if callable(x): x = x(b)
        if x == "drop": return route.abort()
        route.fulfill(status=x.get("_s", 200), content_type="application/json", body="   " + json.dumps(x))
    c.route("**/api/assist", fake)
    n_a = lambda: pg.evaluate("document.querySelectorAll('#aiLog .msg.a').length")
    def talk(text, *steps, files=None, more=1):
        was = n_a(); script[:] = list(steps); calls.clear()
        if files: pg.set_input_files("#aiFile", files); pg.wait_for_timeout(250)
        if text: pg.fill("#aiText", text)
        pg.click("[data-c=send]"); done = until(pg, f"document.querySelectorAll('#aiLog .msg.a').length >= {was + more} && !document.querySelector('#aiLog .msg.wait')", 20000); pg.wait_for_timeout(150); return done
    last = lambda: pg.evaluate("[...document.querySelectorAll('#aiLog .msg.a')].pop().innerText")
    prog = lambda b: json.loads([x["text"] for x in b["messages"][-1]["content"] if x["type"] == "text"][0].split("DRAFT PROGRAM (JSON): ", 1)[1].split("\n\n", 1)[0])
    ask = lambda b: [x["text"] for x in b["messages"][-1]["content"] if x["type"] == "text"][0]
    back = lambda i=1, k=0: json.loads(calls[i]["messages"][-1]["content"][k]["content"])
    def draft():
        pg.wait_for_timeout(1700); r = pg.request.get(B + "/api/workspace").json(); return (r["draft"] or {}).get("draft") or r["program"]

    pg.click("#aiText"); pg.wait_for_timeout(400); intro = pg.inner_text("#aiLog")
    ok("opened: it offers work on the whole cruise, not one day only", "for one day or the whole cruise" in intro and "Check the whole cruise" in intro, intro[:300])

    # ---------- one sentence, every day ----------
    talk("hello", SAYS("Hello.")); P0 = prog(calls[0]); days = P0["days"]; N = len(days)
    ok("it knows the time on the ship, the person, the open day and the whole program", all(x in ask(calls[0]) for x in ["SHIP TIME NOW:", "PERSON: Probe Admin", "OPEN CRUISE:", "Today is "]) and N == 8 and all("events" in x and "port" in x for x in days))
    ok("the rules are not sent by the browser", "You are the assistant" not in json.dumps(calls[0]) and calls[0]["v"] == 2 and "Riverstone Restaurant" in calls[0]["venues"])
    bf = sum("breakfast" in e["title"].lower() for x in days for e in x["events"])
    talk("Move every breakfast 30 minutes later, on all days", DOES(T("change_matching_events", {"title_contains": "breakfast", "shift_minutes": 30})), SAYS("Every breakfast starts 30 minutes later now."))
    r = back(); D = draft(); old = {e["id"]: e for x in days for e in x["events"]}; mv = lambda t: "%02d:%02d" % divmod((int(t[:2]) * 60 + int(t[3:]) + 30) % 1440, 60)
    ok("one sentence changes every breakfast on every day", bf >= 5 and r["matching"] == bf and all(e["t"] == mv(old[e["id"]]["start"]) for x in D["days"] for e in x["events"] if "breakfast" in e["title"].lower()), (bf, r["matching"]))
    ok("nothing else moved", all(e["t"] == old[e["id"]]["start"] for x in D["days"] for e in x["events"] if "breakfast" not in e["title"].lower()))
    ok("the conversation grows step by step and the thought goes back unchanged", [m["role"] for m in calls[1]["messages"]][-3:] == ["user", "assistant", "user"] and calls[1]["messages"][-2]["content"][0]["signature"] == "sig")
    ok("every change is listed, with how many", f"CHANGED IN YOUR DRAFT ({bf})" in last().upper(), last()[:300])
    pg.screenshot(path=SHOTS + "assist_all_days.png")
    pg.evaluate("[...document.querySelectorAll('#aiLog [data-c=undo]')].pop().click()"); D = draft()
    ok("one Undo takes all of it back", all(e["t"] == old[e["id"]]["start"] for x in D["days"] for e in x["events"]) and "UNDONE" in last().upper())

    # ---------- many tools in one answer ----------
    e1, e2 = days[2]["events"][0], days[3]["events"][0]
    talk("Big change", DOES(T("add_events", {"events": [{"days": [2, 3, 4], "start": "4:30 PM", "end": "17:15", "title": "Afternoon Tea", "venue": "Vine Lounge", "type": "dining"}, {"days": [5], "start": "", "title": "No Time Event", "type": "act"}]}, "a"),
            T("update_events", {"events": [{"id": e1["id"], "title": "Renamed By AI", "move_to_day": 6}, {"id": "nope", "title": "x"}]}, "b"), T("delete_events", {"ids": [e2["id"]]}, "c"),
            T("set_days", {"days": [{"day": 2, "note": "A calm day on the river."}, {"day": 7, "all_aboard": "10:45 PM", "photo": "cologne"}]}, "d")), DOES(T("check_program", {})), SAYS("Done **everything** — tea is 4:30 PM – 5:15 PM."))
    D = draft(); has = lambda n, ti: [e for e in D["days"][n - 1]["events"] if e["title"] == ti]
    ok("an event lands on three days at once, with American times understood", all(has(n, "Afternoon Tea") and has(n, "Afternoon Tea")[0]["t"] == "16:30" and has(n, "Afternoon Tea")[0]["e"] == "17:15" for n in (2, 3, 4)))
    ok("what has no start time is refused and reported back, never made up", "no start time" in json.dumps(back(1, 0)) and not has(5, "No Time Event")); ok("an id that does not exist is reported back", back(1, 1)["ids_not_found"] == ["nope"])
    ok("moved to another day, removed, note, all aboard and photo: all in", has(6, "Renamed By AI") and not has(3, "Renamed By AI") and not any(e["id"] == e2["id"] for x in D["days"] for e in x["events"]) and D["days"][1]["note"] == "A calm day on the river." and D["days"][6]["aboard"] == "22:45" and D["days"][6]["img"] == "cologne")
    ok("the check tells it what guests would see differently", back(2)["changes"] >= 6 and back(2)["blocks_publishing"] == "nothing")
    ok("the reply is plain: no stars, no dashes, a span of time reads to", "Done everything, tea is 4:30 PM to 5:15 PM." in last(), last()[:200])
    ok("nothing is published by itself", "Changes not published" in pg.inner_text("#cwStatus") and not any(e["title"] == "Afternoon Tea" for x in pg.request.get(B + "/api/workspace").json()["program"]["days"] for e in x["events"]))

    # ---------- days, the cruise, a wrong order ----------
    talk("Days", DOES(T("change_day_list", {"action": "copy", "day": 1, "to": 3}, "a"), T("change_day_list", {"action": "remove", "day": 3}, "b"), T("set_days", {"days": [{"day": 99, "port": "X"}]}, "c"), T("set_cruise", {"guests": 88, "mid_cruise_question_day": 4}, "d"), T("evil_tool", {}, "e")), SAYS("Ok."))
    D = draft(); res = calls[1]["messages"][-1]["content"]; ok("days copied and removed, the cruise settings changed", len(D["days"]) == N and D["guests"] == 88 and D["pulse"] == 4); ok("a day that does not exist and a tool that does not exist come back as errors", res[2].get("is_error") and "no day 99" in res[2]["content"] and res[4].get("is_error"))

    # ---------- the ship and a notice ----------
    talk("We are at Mainkai", DOES(T("set_ship_location", {"days": [{"day": 4, "place": "Mainkai 35", "notice": "We are moored behind the Viva ship.", "notice_until": "2:30 PM"}]})), SAYS("Set.")); D = draft()
    ok("the ship, its point on the map and the notice with its end are in the draft", D["days"][3].get("shipAddr") == "Mainkai 35" and D["days"][3].get("shipAt") and D["days"][3].get("dockNote") and D["days"][3].get("dockUntil") == "14:30", {k: v for k, v in D["days"][3].items() if k != "events"}); ok("and it is told to have the pin checked", "check the pin" in json.dumps(back()))
    talk("City text", DOES(T("city_page", {"day": 2, "action": "set", "lead": "A small town on the river.", "see": [{"name": "Old Bridge", "about": "Stone bridge."}]})), SAYS("Set.")); ok("a city page can be changed", draft()["days"][1]["city"]["see"][0][0] == "Old Bridge")

    # ---------- files ----------
    talk("", DOES(T("write_day", {"day": 5, "events": [{"start": "07:30", "title": "Breakfast", "type": "dining"}, {"start": "19:00", "title": "Gala Dinner", "venue": "Riverstone Restaurant", "type": "dining"}]})), SAYS("Day 5 is as in the file."), files=DOCX); D = draft()
    ok("a Word file goes with its text, tables included", "DAILY_PROGRAM_09.12.docx" in ask(calls[0]) and "Gala Dinner" in ask(calls[0]) and "Update the program from the attached file." in ask(calls[0])); ok("a whole day is written from it", sorted(e["title"] for e in D["days"][4]["events"]) == ["Breakfast", "Gala Dinner"])
    talk("Use the plan", DOES(T("read_file", {"file": "Cruise plan.xlsx", "part": "Plan A", "from": 30000}, "a"), T("read_file", {"file": "Cruise plan.xlsx", "part": "Plan B"}, "b"), T("search_files", {"text": "serenade"}, "c")), SAYS("Read."), files=XLSX); a0 = ask(calls[0])
    ok("a big file is not cut: it is listed by parts and read where needed", "too long to show" in a0 and "Plan A" in a0 and "Row 8" in back(1, 0)["text"] and "Moonlight Serenade" in back(1, 1)["text"] and back(1, 2)["found"] == 1, a0[-900:])
    ok("a tab with guests is never opened and never sent", "Not opened" in a0 and "Rooming List" in a0 and "Secretname" not in json.dumps(calls))
    talk("And from the same file again", DOES(T("read_file", {"file": "cruise plan", "part": "Plan B"})), SAYS("Yes.")); ok("the file stays at hand for the next question", "ATTACHED EARLIER" in ask(calls[0]) and "Moonlight" in back()["text"])
    talk("Look at this", SAYS("Seen."), files=PNG); ok("a photo goes as a picture", calls[0]["messages"][-1]["content"][0]["type"] == "image" and len(calls[0]["messages"][-1]["content"][0]["source"]["data"]) > 1000)

    # ---------- what needs the person ----------
    for i, (r, t) in enumerate([(2, "Cold soup"), (5, "Lovely")]): pg.request.post(B + "/api/feedback", headers=H, data=json.dumps({"rating": r, "topic": "Food and dining", "text": t, "day": 4, "sid": "2026-12-05-magic", "cid": f"aitest-{i}-abcdef"}))
    pg.reload(); pg.wait_for_selector("body.crewmode"); pg.wait_for_timeout(1800)
    talk("Low ratings?", DOES(T("get_feedback", {"max_rating": 2})), lambda b: DOES(T("handle_feedback", {"ids": [json.loads(b["messages"][-1]["content"][0]["content"])["ratings"][0]["id"]], "note": "Spoke with the guest"}, "h")), SAYS("Ready to confirm."))
    ok("it reads the feedback with the guest's words", back()["matching"] == 1 and back()["ratings"][0]["comment"] == "Cold soup"); card = "[...document.querySelectorAll('#aiLog .ai-card')].pop()"; handled = lambda: [f for f in pg.request.get(B + "/api/feedback?sid=2026-12-05-magic").json()["feedback"] if f["text"] == "Cold soup"][0]["handledAt"]
    ok("marking as handled is only prepared", back(2)["done"] is False and handled() is None); pg.screenshot(path=SHOTS + "assist_card.png")
    pg.evaluate(card + ".querySelector('[data-c=aiok]').click()"); pg.wait_for_timeout(500); ok("the first click only asks", handled() is None and "click again" in pg.evaluate(card + ".innerText").lower(), pg.evaluate(card + ".innerText"))
    pg.evaluate(card + ".querySelector('[data-c=aiok]').click()"); until(pg, card + ".innerText.includes('Marked as handled.')"); ok("the second click does it", handled() is not None)
    talk("Publish it", DOES(T("publish", {})), SAYS("Ready to publish.")); v0 = pg.request.get(B + "/api/workspace").json()["ver"]; pg.evaluate(card + ".querySelector('[data-c=aiok]').click()"); ok("publish opens the usual question first", until(pg, "document.getElementById('dlgTitle') && document.getElementById('dlgTitle').innerText.includes('Publish to')") and pg.request.get(B + "/api/workspace").json()["ver"] == v0)
    ok("the list there names the notice and the city page too", "notice for guests" in pg.inner_text("#dlg") or "more" in pg.inner_text("#dlg"))
    pg.click("[data-c=publishgo]"); pg.wait_for_timeout(2500); ok("and the person publishes", pg.request.get(B + "/api/workspace").json()["ver"] > v0)
    talk("Guests", DOES(T("get_guests", {})), SAYS("No list yet.")); ok("a cruise without a guest list says so", "No guest list yet" in json.dumps(back()))
    sid = pg.request.get(B + "/api/workspace").json()["cruise"]; pg.request.put(B + "/api/guests?sid=" + sid, headers=H, data=json.dumps({"list": [{"name": "Anna Berg", "room": "301"}, {"name": "Tom Hill", "room": "205"}]}))
    talk("Anna moves to 310, add Eva Stone in 301", DOES(T("get_guests", {"search": "anna"})), lambda b: DOES(T("change_guests", {"changes": [{"action": "change", "id": json.loads(b["messages"][-1]["content"][0]["content"])["list"][0]["id"], "room": "310"}, {"action": "add", "name": "Eva Stone", "room": "301"}]}, "g")), SAYS("Ready to confirm."))
    for _ in range(2): pg.evaluate(card + ".querySelector('[data-c=aiok]').click()"); pg.wait_for_timeout(400)
    until(pg, card + ".innerText.includes('Saved.')"); gl = {g["name"]: g["room"] for g in pg.request.get(B + "/api/guests?sid=" + sid).json()["list"]}; ok("guests are moved and added after two clicks, the others stay", gl == {"Anna Berg": "310", "Tom Hill": "205", "Eva Stone": "301"}, gl)

    # ---------- another cruise ----------
    talk("Make a new cruise from this one", DOES(T("new_cruise", {"copy_program": True}, "a"), T("set_cruise", {"title": "Spring Sailing", "first_day": "2027-04-01"}, "b")), SAYS("The new cruise is a draft.")); W = pg.request.get(B + "/api/workspace").json()
    ok("a new cruise is built as a copy, the old one is untouched", "Spring Sailing" in pg.inner_text("#cwCruise") and pg.evaluate("document.querySelectorAll('#cwMain .cw-days [role=tab]').length") == N, pg.inner_text("#cwCruise")[:300])
    pg.wait_for_timeout(1500); talk("Back to the other one", DOES(T("open_cruise", {"sid": sid})), SAYS("Open.")); ok("it opens another cruise and gets its program", "OPEN CRUISE" in back()["now"] and "Spring Sailing" not in pg.evaluate("(document.querySelector('#cwCruise select') || {selectedOptions:[{textContent:''}]}).selectedOptions[0].textContent"))
    was = draft(); pg.evaluate("[...document.querySelectorAll('#aiLog [data-c=undo]')].pop().click()"); pg.wait_for_timeout(500); ok("Undo of one cruise never lands on another", "another cruise" in pg.inner_text("#cwToast") and draft() == was)

    # ---------- when something goes wrong ----------
    talk("Slow one", {"slow": True}, SAYS("Here now.")); ok("too slow: it is asked again in a quicker way", calls[1]["quick"] is True and "Here now." in last())
    talk("Weak Wi-Fi", "drop", SAYS("Back.")); ok("a lost connection is tried once more by itself", "Back." in last())
    talk("Half", DOES(T("add_events", {"events": [{"days": [1], "start": "23:00", "title": "Late Bar", "type": "dining"}]})), {"_s": 502, "error": "The assistant did not answer this time. Please send it again."})
    ok("it breaks off in the middle: it says so, shows what is in, and Undo is there", "send it again" in last() and "is in your draft" in last() and "Late Bar" in last() and "Undo" in pg.evaluate("[...document.querySelectorAll('#aiLog .msg.a')].pop().textContent"))
    talk("Limit", {"_s": 429, "error": "The assistant has answered 150 times in the last 24 hours. That is the daily limit. Try again tomorrow."}); ok("the daily limit is said in plain words", "daily limit" in last())
    c.close()

    c, pg = ctx(w=390, h=844); pg.click("#aiText"); pg.wait_for_timeout(500)
    ok("on a phone the assistant fits the screen", pg.evaluate("(() => { const r = document.getElementById('cwAi').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()")); pg.screenshot(path=SHOTS + "assist_phone.png"); c.close()
    ok("no errors on any page", errs == [], errs[:5]); br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
