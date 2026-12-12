"""A long comment is never cut short without a word. A guest may write about 1,600 words (10,000 characters). Near the end
of that room a counter shows. A text that is too long is not sent: the guest is told by how much and keeps every word."""
import os, sys, json, tempfile
from playwright.sync_api import sync_playwright
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), ""); os.makedirs(SHOTS, exist_ok=True)
B = "http://localhost:8765"; ok_all = True
def ok(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond); print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)[:400]) if (extra != "" and not cond) else ""))
WORDS = "The dinner was wonderful and the crew looked after us all week. "      # 64 characters
def text(n): return (WORDS * (n // len(WORDS) + 1))[:n - 1] + "."
FILL = "(t) => { const el = document.querySelector('#fbText'); el.value = t; el.dispatchEvent(new Event('input', {bubbles: true})); }"
COUNT = "document.querySelector('#fbCount').textContent.trim()"

with sync_playwright() as p:
    br = p.chromium.launch(); errs = []; posts = []
    c = br.new_context(viewport={"width": 390, "height": 844}, service_workers="block", has_touch=True, is_mobile=True, timezone_id="Europe/Berlin"); pg = c.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("request", lambda r: posts.append(json.loads(r.post_data)) if r.method == "POST" and r.url.endswith("/api/feedback") else None)
    pg.clock.install(time="2026-12-08T10:00:00Z"); pg.goto(B + "/"); pg.wait_for_timeout(1300)
    pg.tap('#tabs [data-t="feedback"]'); pg.wait_for_timeout(700)
    pg.tap(".stars button:nth-child(4)"); pg.tap('.opts button >> nth=1')
    pg.evaluate(FILL, text(3000)); ok("3,000 characters, more than the old limit: no counter, nothing in the way", pg.evaluate(COUNT) == "" and pg.locator("#fbCount").is_hidden(), pg.evaluate(COUNT))
    pg.evaluate(FILL, text(9000)); ok("9,000 characters: a quiet counter shows how much room is left", pg.evaluate(COUNT) == "9,000 of 10,000 characters" and not pg.evaluate("document.querySelector('#fbCount').classList.contains('over')"), pg.evaluate(COUNT))
    pg.evaluate(FILL, text(10500)); t = pg.evaluate(COUNT)
    ok("10,500 characters: the guest is told it is 500 too long, in plain words", t == "Your message is 500 characters too long. Please shorten it, so nothing is cut off." and pg.evaluate("document.querySelector('#fbCount').classList.contains('over')"), t)
    ok("the warning fits the phone", pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0)
    pg.tap('[data-act="sendfb"]'); pg.wait_for_timeout(900)
    ok("Send does not send it: nothing leaves the phone, and every word is still in the box", posts == [] and "Thank you" not in pg.inner_text("#p-feedback") and pg.evaluate("document.querySelector('#fbText').value.length") == 10500, [len(posts)])
    pg.screenshot(path=SHOTS + "long_warning.png")
    pg.evaluate(FILL, text(10001)); ok("one character too long says character, not characters", pg.evaluate(COUNT).startswith("Your message is 1 character too long."), pg.evaluate(COUNT))
    whole = text(9990); pg.evaluate(FILL, whole); pg.tap('[data-act="sendfb"]'); pg.wait_for_timeout(1200)
    ok("shortened to 9,990 characters: it is sent whole, to the last word", len(posts) == 1 and posts[0]["text"] == whole and "Thank you" in pg.inner_text("#p-feedback"), [len(posts), len(posts[0]["text"]) if posts else None])
    r = pg.request.post(B + "/api/feedback", headers={"content-type": "application/json", "x-tc": "1"}, data=json.dumps({"rating": 5, "topic": "Food and dining", "text": text(9500), "day": 4, "sid": "2026-12-05-magic", "cid": "long-test-0001"}))
    ok("the server takes a long comment", r.status == 201, r.status)
    ok("no errors on the page", errs == [], errs[:3]); br.close()
print("ALL PASSED" if ok_all else "SOMETHING FAILED"); sys.exit(0 if ok_all else 1)
