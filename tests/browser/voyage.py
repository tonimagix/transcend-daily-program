"""The whole sailing, hour by hour, on a guest phone. For every day and many moments of each day the page must be right:
three days at the top, the right things under Happening now, the right countdown, American times, no broken words,
no dashes, every photo loaded. The expected answers are worked out here from the program file, independently of the page."""
import os, re, sys, json, datetime, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
B = "http://localhost:8765"; ok_all = True; fails = []
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond)
    if not cond: fails.append(name); print("FAIL " + name + ((" | " + str(extra)[:400]) if extra != "" else ""))
src = open(os.path.join(ROOT, "site", "program.js"), encoding="utf-8").read()
P = json.loads(re.sub(r"^\s*/\*.*?\*/\s*", "", src, flags=re.S).replace("window.TC_PROGRAM =", "", 1).strip().rstrip(";"))
start = datetime.date.fromisoformat(P["start"]); days = P["days"]; N = len(days)
mins = lambda t: int(t[:2]) * 60 + int(t[3:])
# Guests see the cruise only between its start and its end, to the minute (ship time). A cruise that is open before its
# start (early) also shows before its first minute: until its first day the page says when it begins.
OPEN_A = P["start"] + "T" + (P.get("from") or "00:00"); OPEN_B = (start + datetime.timedelta(days=N - 1)).isoformat() + "T" + (P.get("until") or "23:59"); EARLY = P.get("early") is True
def end_of(e):
    if not e.get("e"): return mins(e["t"]) + 45
    en = mins(e["e"]); return en + 1440 if en <= mins(e["t"]) else en
def fmt(t): h, m = int(t[:2]), int(t[3:]); return f"{(h % 12) or 12}:{m:02d} {'AM' if h < 12 else 'PM'}"
def dur(m): return (f"{m // 60} {'hours' if m >= 120 else 'hour'}" + (f" {m % 60} min" if m % 60 else "")) if m >= 60 else f"{m} min"
def ticker(i, m):
    d = days[i]; nxt = days[i + 1] if i + 1 < N else None
    if d.get("arrive") and m < mins(d["arrive"]): return f"We arrive in {d['port']} in {dur(mins(d['arrive']) - m)}"
    if d.get("aboard") and m < mins(d["aboard"]): return f"All aboard in {dur(mins(d['aboard']) - m)}"
    if d.get("depart") and m < mins(d["depart"]): return f"We sail in {dur(mins(d['depart']) - m)}"
    if d.get("depart") and nxt: return f"Now sailing to {nxt['port']}"
    return ""
BAD = re.compile(r"undefined|NaN|\bnull\b|Invalid|\[object|\bfunction\b")
H24 = re.compile(r"(?<![\d:])(?:1[3-9]|2[0-3]):[0-5]\d(?!\s?[AP]M)|(?<![\d:])\d{1,2}:[0-5]\d(?!\d)(?!\s?[AP]M)")
DASH = re.compile("[–—]")
MOMENTS = ["00:10", "05:45", "07:40", "09:35", "12:05", "14:35", "15:50", "17:10", "18:40", "20:20", "22:35", "23:50"]
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    c = br.new_context(viewport={"width": 390, "height": 844}, service_workers="block", has_touch=True, is_mobile=True)
    c.add_init_script("try { localStorage.setItem('tc-team', '1'); } catch(e){}")        # any moment can be previewed on a team device
    pg = c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" and "401" not in m.text else None)
    seen = 0
    def load(day, hm):
        pg.goto(f"{B}/?as={day.isoformat()}T{hm}"); pg.wait_for_function("!document.documentElement.classList.contains('boot')"); pg.wait_for_timeout(350)
    def words(where):
        t = pg.inner_text("#app")
        ok(f"{where}: no broken words on the page", not BAD.search(t), BAD.search(t) and t[max(0, BAD.search(t).start() - 40):BAD.search(t).end() + 40])
        ok(f"{where}: no long dashes", not DASH.search(t), DASH.search(t) and t[max(0, DASH.search(t).start() - 40):DASH.search(t).end() + 20])
        ok(f"{where}: every time is written the American way", not H24.search(t), H24.search(t) and t[max(0, H24.search(t).start() - 40):H24.search(t).end() + 20])
        return t
    for i in range(-2, N + 3):
        day = start + datetime.timedelta(days=i)
        for hm in (MOMENTS if 0 <= i < N else ["09:00", "21:30"]):
            m = mins(hm); where = f"{day:%a %b %d} {fmt(hm)}"; load(day, hm); seen += 1
            t = words(where)
            moment = f"{day.isoformat()}T{hm}"
            if moment > OPEN_B or (moment < OPEN_A and not EARLY):
                # the cruise is over, or has not begun and is not open before its start: the welcome page, and nothing of the cruise on it
                line = (f"Your daily program will be ready for you {'today' if day == start else f'{start:%A}, {start:%B} {start.day}'} at {fmt(OPEN_A[11:])}." if moment < OPEN_A else "Your daily program will be ready for you when your journey begins.")
                ok(f"{where}: no cruise is running, so the welcome page shows", pg.evaluate("document.documentElement.classList.contains('closed')") and " ".join(pg.inner_text(".closedpg h1").split()) == "Welcome on board" and " ".join(pg.inner_text(".closedpg p").split()) == line, t[:200])
                ok(f"{where}: nothing of the cruise is on the page", pg.locator("#track, #dayBody, .row, .nowband").count() == 0 and pg.evaluate("getComputedStyle(document.querySelector('#tabs')).display") == "none" and not any(d["port"] in t for d in days) and P["title"] not in t, t[:200])
                continue
            strip = pg.evaluate("[...document.querySelectorAll('#track .day')].map(d => [d.classList.contains('today'), d.innerText.replace(/\\s+/g, ' ').trim()])")
            want = [(day + datetime.timedelta(days=k)).day for k in (-1, 0, 1)]
            ok(f"{where}: three days at the top, yesterday, today and tomorrow", len(strip) == 3 and [int((re.search(r"(\d{1,2})", s[1]) or re.match("(0)", "0")).group(1)) for s in strip] == want and [s[0] for s in strip] == [False, True, False], strip)
            if 0 <= i < N:
                d = days[i]; ev = sorted(d["events"], key=lambda e: mins(e["t"]))
                now = sorted([e for e in ev if mins(e["t"]) <= m < end_of(e)], key=end_of)
                shown = pg.evaluate("[...document.querySelectorAll('#dayBody .nowband:not(.next) .now h2')].map(h => h.textContent)")
                ok(f"{where}: Happening now shows exactly what is on", shown == [e["title"] for e in now], [shown, [e["title"] for e in now]])
                for k, e in enumerate(now):
                    line = pg.evaluate(f"document.querySelectorAll('#dayBody .nowband:not(.next) .now .ends')[{k}].innerText.replace(/\\s+/g, ' ')")
                    ok(f"{where}: {e['title']} started {fmt(e['t'])} and ends in {dur(end_of(e) - m)}", f"Started {fmt(e['t'])}" in line and f"Ends in {dur(end_of(e) - m)}" in line, line)
                rest = [e for e in ev if mins(e["t"]) > m]
                nxt = pg.evaluate("(() => { const b = document.querySelector('#dayBody .nowband.next'); return b ? b.innerText.replace(/\\s+/g, ' ') : ''; })()")
                if not now and rest: ok(f"{where}: Up next is {rest[0]['title']} in {dur(mins(rest[0]['t']) - m)}", "UP NEXT" in nxt.upper() and rest[0]["title"] in nxt and f"Starts {fmt(rest[0]['t'])}" in nxt and f"In {dur(mins(rest[0]['t']) - m)}" in nxt, nxt)
                elif not now and ev: ok(f"{where}: the day is over, the page says so and names tomorrow", "that is today's program" in nxt.lower() and ((days[i + 1]["port"].lower() in nxt.lower()) if i + 1 < N else "thank you for sailing with us" in nxt.lower()), nxt)
                else: ok(f"{where}: no Up next while something is on", nxt == "", nxt)
                tk = pg.evaluate("(() => { const e = document.querySelector('#dayBody .ticker'); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : ''; })()")
                ok(f"{where}: the countdown is right", tk == ticker(i, m), [tk, ticker(i, m)])
                past = [e for e in ev if end_of(e) <= m]
                more = pg.evaluate("(() => { const e = document.querySelector('#dayBody [data-act=earlier]'); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })()")
                ok(f"{where}: Earlier today counts {len(past)}", (f"({len(past)})" in more) if past else more == "", more)
                listed = pg.evaluate("document.querySelectorAll('#dayBody ol li').length")
                ok(f"{where}: every event of the day is on the page once", listed == len(ev) - len(now) - (1 if (not now and rest) else 0), [listed, len(ev), len(now)])
                ok(f"{where}: the page is about {d['port']}", d["port"] in pg.inner_text("#dayTitle"), pg.inner_text("#dayTitle"))
                if hm == "12:05":
                    img = pg.evaluate("(() => { const i = document.querySelector('#stack img'); return i ? [i.complete, i.naturalWidth] : null; })()")
                    ok(f"{where}: the photo of {d['port']} is loaded", img is None or (img[0] and img[1] > 200), img)
                    # tomorrow and yesterday open from the strip and are complete too
                    for k, lab in ((2, "tomorrow"), (0, "yesterday")):
                        pg.click(f"#track .day >> nth={k}"); pg.wait_for_timeout(450); words(f"{where}, {lab}")
                        j = i + (1 if k == 2 else -1)
                        if 0 <= j < N:
                            ok(f"{where}: {lab} shows {days[j]['port']} with all its events and nothing marked as now", days[j]["port"] in pg.inner_text("#dayTitle") and pg.locator("#dayBody ol li").count() == len(days[j]["events"]) and pg.locator("#dayBody .nowband").count() == 0, [pg.inner_text("#dayTitle"), pg.locator("#dayBody ol li").count(), len(days[j]["events"])])
                    pg.click("#track .day >> nth=1"); pg.wait_for_timeout(350)
                    # the itinerary and today's city page
                    pg.click('#tabs [data-t="route"]'); pg.wait_for_timeout(450); words(f"{where}, itinerary")
                    ok(f"{where}: the itinerary lists every port", pg.locator("#p-route .stop").count() == N, pg.locator("#p-route .stop").count())
                    pg.click(f"#p-route .stop >> nth={i}"); pg.wait_for_selector("#dlg[open] h2"); pg.wait_for_timeout(500); s = pg.inner_text("#dlg")
                    ok(f"{where}: the city page of {d['port']} opens, with places and a map button for each", d["port"] in s and not BAD.search(s) and not DASH.search(s) and pg.locator("#dlg [data-act=map]").count() >= 3, s[:200])
                    hrefs = pg.evaluate("[...document.querySelectorAll('#dlg [data-act=map]')].map(a => a.href)")
                    ok(f"{where}: every map button leads to Google Maps with a place", all(h.startswith("https://www.google.com/maps/dir/?api=1&destination=") and "travelmode=walking" in h for h in hrefs), hrefs[:2])
                    pics = pg.evaluate("[...document.querySelectorAll('#dlg img')].filter(i => i.complete && i.naturalWidth === 0).length")
                    ok(f"{where}: no broken picture on the city page", pics == 0, pics)
                    pg.keyboard.press("Escape"); pg.wait_for_timeout(450)
                    pg.click("#askBtn"); pg.wait_for_timeout(450); words(f"{where}, feedback"); pg.click("#dlg .sh-top [data-act=close]"); pg.wait_for_timeout(450)
                    pg.click('#tabs [data-t="health"]'); pg.wait_for_timeout(350); words(f"{where}, health")
                if hm == "20:20" and i in (0, 3, 6):
                    pg.screenshot(path=SHOTS + f"voyage_day{i + 1}_evening.png", full_page=True)
            else:
                # open before its start, on a day before the first: the page says when the cruise begins and shows no schedule for today
                left = -i; head = " ".join(pg.inner_text("#dayTitle h1").split()); body = " ".join(pg.inner_text("#dayBody").split())
                ok(f"{where}: before the first day the page says when the cruise begins", head == ("Your cruise begins tomorrow" if left == 1 else f"Your cruise begins in {left} days") and f"Your cruise begins {start:%A}, {start:%B} {start.day} in {days[0]['port']}." in body, [head, body[:200]])
                ok(f"{where}: no schedule for a day before the cruise", pg.locator("#dayBody .offday").count() == 1 and pg.locator("#dayBody .nowband").count() == 0 and pg.locator("#dayBody ol li").count() == 0, body[:200])
                ok(f"{where}: tomorrow's program is offered only on the day before", pg.locator("#dayBody .offday [data-act=day]").count() == (1 if left == 1 else 0) and pg.locator("#dayBody .offday [data-act=tab][data-t=route]").count() == 1)
                if left == 1 and hm == "21:30":
                    pg.click("#dayBody .offday [data-act=day]"); pg.wait_for_timeout(450); words(f"{where}, tomorrow")
                    ok(f"{where}: tomorrow shows {days[0]['port']} with all its events and nothing marked as now", days[0]["port"] in pg.inner_text("#dayTitle") and pg.locator("#dayBody ol li").count() == len(days[0]["events"]) and pg.locator("#dayBody .nowband").count() == 0, [pg.inner_text("#dayTitle"), pg.locator("#dayBody ol li").count()])
                    pg.click('#tabs [data-t="route"]'); pg.wait_for_timeout(450); words(f"{where}, itinerary")
                    ok(f"{where}: the itinerary lists every port", pg.locator("#p-route .stop").count() == N, pg.locator("#p-route .stop").count())
                    pg.screenshot(path=SHOTS + "voyage_evening_before.png", full_page=True)
    ok("no script errors during the whole walk", not errs, errs[:3])
    br.close()
print(f"{seen} moments of the sailing walked, {len(fails)} problems")
print("ALL PASS" if ok_all else "SOME CHECKS FAILED"); sys.exit(0 if ok_all else 1)
