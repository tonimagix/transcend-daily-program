import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))            # the repository
SHOTS = os.path.join(os.environ.get("TC_SHOTS") or os.path.join(tempfile.gettempdir(), "tc-shots"), "")   # screenshots and downloads land here
os.makedirs(SHOTS, exist_ok=True)
import asyncio, json, re, sys
from playwright.async_api import async_playwright
B="http://localhost:8765"; S=SHOTS
log=[]
def ok(name, cond, extra=""):
    log.append((bool(cond), name, extra)); print(("PASS " if cond else "FAIL ")+name+(" | "+str(extra) if extra and not cond else ""))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs=[]
        async def ctx(w,h,touch=False):
            c = await b.new_context(viewport={"width":w,"height":h}, has_touch=touch, accept_downloads=True)
            pg = await c.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append("console: "+m.text) if m.type=="error" and "401" not in m.text and "403" not in m.text and "409" not in m.text and "429" not in m.text and "400" not in m.text else None)
            # Every browser in this test stands on the first day of the cruise, whatever the date really is. Without this the
            # workspace opened on the real "today", and during the real cruise the edits below landed on another day.
            await pg.clock.install(time="2026-12-05T13:00:00Z"); return pg
        toast = lambda pg: pg.inner_text("#cwToast")
        # ---------- guest on a phone
        g = await ctx(390,844,True); await g.goto(B+"/?install=ios"); await g.wait_for_timeout(2600)
        ok("guest: program from the sailing file", "Frankfurt" in await g.inner_text("#dayTitle h1"))
        ok("guest: install pop-up shows", await g.locator("#install.on").count()==1); await g.screenshot(path=S+"g_install.png")
        await g.click("[data-act=install]"); await g.wait_for_timeout(700); ok("guest: iPhone steps open", "Add to Home Screen" in await g.inner_text("#dlg")); await g.screenshot(path=S+"g_install_ios.png")
        await g.click("#dlg [data-act=close] >> nth=0"); await g.wait_for_timeout(600); await g.click("[data-act=later]"); await g.wait_for_timeout(800); ok("guest: Not now hides it", await g.locator("#install.on").count()==0)
        async def rate(stars, topic, text):
            (await g.click("#dlg .sh-top [data-act=close]"), await g.wait_for_timeout(500)) if await g.evaluate("document.getElementById('dlg').open") else None; await g.click("#askBtn"); await g.wait_for_timeout(500)
            if await g.locator("[data-act=again]").count(): await g.click("[data-act=again]"); await g.wait_for_timeout(200)
            await g.click(f"[data-act=rate][data-v='{stars}']"); await g.click(f"[data-act=pick][data-v='{topic}']"); await g.fill("#fbText", text); await g.click("[data-act=sendfb]"); await g.wait_for_timeout(500)
        await rate(5,"Food and dining","Wonderful dinner"); ok("guest: thank you and the recommend question", await g.locator("#reco .nps button").count()==11); await g.screenshot(path=S+"g_reco.png")
        await g.click("[data-act=reco][data-v='9']"); await g.wait_for_timeout(300); ok("guest: recommend answer noted", "9 out of 10" in await g.inner_text("#reco"))
        await rate(2,"Stateroom","Room was not ready"); ok("guest: recommend asked only once", await g.locator("#reco").count()==0)
        await rate(4,"Entertainment","")
        await g.click("#dlg .sh-top [data-act=close]"); await g.wait_for_timeout(500); await g.click("#tabs [data-t=program]"); await g.wait_for_timeout(300); await g.click("[data-act=open] >> text=Welcome Reception"); await g.wait_for_timeout(600); await g.click("#dlg [data-act=close] >> nth=0"); await g.wait_for_timeout(600); await g.click(".day >> nth=2"); await g.wait_for_timeout(900)
        await g.click("#tabs [data-t=health]"); await g.wait_for_timeout(500); t = await g.inner_text("#p-health")
        ok("health: partner page with the seven day benefit", "Seven days of complimentary access" in t and "does not provide medical diagnoses" in t and await g.locator("#p-health .feat li").count()==8)
        await g.evaluate("flush()"); await g.wait_for_timeout(500)
        ok("health: button opens the link from the release", await g.get_attribute("#p-health a.btn","href")=="https://yourhealthcompanion.com/" and await g.get_attribute("#p-health a.btn","target")=="_blank"); await g.screenshot(path=S+"g_health.png", full_page=True)
        # ---------- first management login
        m = await ctx(1440,900); await m.goto(B+"/#setup"); await m.wait_for_timeout(1200)
        ok("setup: first login form", "First" in await m.inner_text("#dlgTitle")); await m.screenshot(path=S+"m_setup.png")
        await m.fill("#suName","Antonio"); await m.fill("#suEmail","antonio@transcend.test"); await m.fill("#suPass","short"); await m.fill("#suCode","LOCAL-SETUP"); await m.click("[data-act=setup]"); await m.wait_for_timeout(500)
        ok("setup: short password refused", "8 characters" in await m.inner_text("#err"))
        await m.fill("#suPass","Mgmt-test-pass-1"); await m.fill("#suCode","WRONG"); await m.click("[data-act=setup]"); await m.wait_for_timeout(500); ok("setup: wrong code refused", "setup code" in await m.inner_text("#err"))
        await m.fill("#suCode","LOCAL-SETUP"); await m.click("[data-act=setup]"); await m.wait_for_timeout(1800)
        ok("admin: workspace opens", await m.locator("body.crewmode").count()==1); nav0 = await m.inner_text("#cwNav"); ok("admin: six sections with Insights", "INSIGHTS" in nav0 and "TEAM" in nav0 and "SHARE" in nav0, nav0); ok("admin: level shown in the bar", "ADMIN ACCESS" in (await m.inner_text("#cwRole")).upper())
        await m.click("[data-c=nav][data-s=insights]"); await m.wait_for_timeout(1500); t = await m.inner_text("#cwMain"); ok("insights: counts what the guest did", "Guests opened the app" in t and "Welcome Reception" in t and "Health" in t, t[:400]); await m.screenshot(path=S+"m_insights.png", full_page=True)
        ok("insights: bar fits the screen", (await m.evaluate("document.documentElement.scrollWidth - innerWidth"))==0 and (await m.evaluate("document.querySelector('.cw-bar img').offsetWidth"))>80)
        await m.click("[data-c=nav][data-s=program]"); await m.wait_for_timeout(400)
        ok("management: name in the bar", "antonio" in (await m.inner_text("#cwAcct")).lower()); await m.screenshot(path=S+"m_program.png")
        await m.click("#cwBell"); await m.wait_for_timeout(700); t = await m.inner_text("#dlg"); ok("alerts: missing all aboard times listed", "no all aboard time" in t); ok("alerts: low rating listed", "low rating needs follow up" in t, t[:300]); await m.screenshot(path=S+"m_alerts.png")
        await m.click("#dlg .btn.out"); await m.wait_for_timeout(600)
        # team
        await m.click("[data-c=nav][data-s=team]"); await m.wait_for_timeout(900)
        await m.fill("#uName","Simona"); await m.fill("#uEmail","simona@transcend.test"); await m.select_option("#uRole","ship"); await m.click("[data-c=uadd]"); await m.wait_for_timeout(250); await m.click("[data-c=uadd]"); await m.wait_for_timeout(1500)
        code_ship = (await m.inner_text(".cw-code")).strip(); ok("team: one-time code for the ship login", re.match(r"^[A-Z2-9]{4}-[A-Z2-9]{4}$", code_ship) is not None, code_ship); await m.screenshot(path=S+"m_code.png")
        await m.click("#dlg [data-act=close] >> nth=0"); await m.wait_for_timeout(600)
        await m.fill("#uName","Kim"); await m.fill("#uEmail","kim@transcend.test"); await m.select_option("#uRole","executive"); await m.click("[data-c=uadd]"); await m.wait_for_timeout(250); await m.click("[data-c=uadd]"); await m.wait_for_timeout(1500)
        code_exec = (await m.inner_text(".cw-code")).strip(); await m.click("#dlg [data-act=close] >> nth=0"); await m.wait_for_timeout(600)
        await m.fill("#uName","Dup"); await m.fill("#uEmail","kim@transcend.test"); await m.click("[data-c=uadd]"); await m.wait_for_timeout(250); await m.click("[data-c=uadd]"); await m.wait_for_timeout(900); ok("team: same email twice refused", "already has a login" in await toast(m))
        ok("team: three people listed", await m.locator(".people tbody tr[data-id]").count()==3); await m.screenshot(path=S+"m_team.png", full_page=True)
        # edit, autosave, publish with review
        await m.click("[data-c=nav][data-s=program]"); await m.wait_for_timeout(400)
        await m.evaluate("(() => { const el = document.querySelector('.er [data-f=title]'); el.textContent = 'Boarding Begins'; el.dispatchEvent(new Event('input',{bubbles:true})); })()"); await m.wait_for_timeout(2200)
        ok("draft: status shows unpublished", "not published" in await m.inner_text("#cwStatus")); ok("draft: bar says who and that guests do not see it", "Guests do not see it" in await m.inner_text("#cwNote"), await m.inner_text("#cwNote"))
        d = await m.evaluate("fetch('/api/workspace',{headers:{'x-tc':'1'}}).then(r=>r.json())"); ok("draft: saved on the server for the whole team", d["draft"]["draft"] is not None and d["draft"]["by"]=="Antonio")
        await m.click("#cwPublish"); await m.wait_for_timeout(700); t = await m.inner_text("#dlg"); ok("publish: review lists the change", "new title" in t, t[:400]); ok("publish: review lists the checks", "worth a look first" in t.lower()); await m.screenshot(path=S+"m_publish.png")
        ok("publish: nothing is live before the second confirmation", (await g.evaluate("fetch('/api/program').then(r=>r.json())"))["ver"]==0)
        await m.click("[data-c=publishgo]"); await m.wait_for_timeout(1800); ok("publish: confirmation toast", "Published" in await toast(m), await toast(m)); ok("publish: status back to all published", "All published" in await m.inner_text("#cwStatus")); ok("publish: bar names who published", "Antonio published" in await m.inner_text("#cwNote"), await m.inner_text("#cwNote"))
        await g.click("#tabs [data-t=program]"); await g.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await g.wait_for_timeout(1500); await g.click(".day >> nth=1"); await g.wait_for_timeout(800)
        ok("guest: phone updates by itself after the publish", "Boarding Begins" in await g.inner_text("#dayBody") and "General Boarding" not in await g.inner_text("#dayBody"))
        # ---------- ship team
        s = await ctx(1440,900); await s.goto(B+"/#crew"); await s.wait_for_timeout(1200); ok("ship: sign in asks for email and password", await s.locator("#liEmail").count()==1); await s.screenshot(path=S+"s_login.png")
        await s.fill("#liEmail","simona@transcend.test"); await s.fill("#liPass","wrong-password"); await s.click("[data-act=login]"); await s.wait_for_timeout(900); ok("ship: wrong password refused", "not right" in await s.inner_text("#err"))
        await s.fill("#liPass",code_ship); await s.click("[data-act=login]"); await s.wait_for_timeout(1200); ok("ship: must choose an own password first", "Choose your" in await s.inner_text("#dlgTitle")); await s.screenshot(path=S+"s_newpass.png")
        await s.fill("#pwNew","Ship-test-pass-1"); await s.fill("#pwNew2","different"); await s.click("[data-act=setpass]"); await s.wait_for_timeout(500); ok("ship: mismatch refused", "not the same" in await s.inner_text("#err"))
        await s.fill("#pwNew2","Ship-test-pass-1"); await s.click("[data-act=setpass]"); await s.wait_for_timeout(1800)
        nav = await s.inner_text("#cwNav"); ok("ship: sees Program, Feedback, Share only", "PROGRAM" in nav and "FEEDBACK" in nav and "GUEST FEEDBACK" not in nav and "KPI" not in nav and "SHARE" in nav and "TEAM" not in nav and "CRUISES" not in nav and "INSIGHTS" not in nav, nav)
        ok("ship: cannot read insights", (await s.evaluate("fetch('/api/insights',{headers:{'x-tc':'1'}}).then(r=>r.status)"))==403)
        ok("ship: cannot reach the team list", (await s.evaluate("fetch('/api/users',{headers:{'x-tc':'1'}}).then(r=>r.status)"))==403)
        await s.click("[data-c=nav][data-s=feedback]"); await s.wait_for_timeout(1300); t = await s.inner_text("#cwMain"); ok("ship KPIs: real ratings", "3 ratings" in t and "Example" not in t, t[:200]); ok("ship KPIs: recommend score from one answer", "+100" in t)
        await s.click("[data-c=fbdone]"); await s.wait_for_timeout(600); await s.fill("#fuNote","Spoke with the guest, room serviced again"); await s.click("[data-c=fbsave]"); await s.wait_for_timeout(1200)
        t = await s.inner_text("#cwMain"); ok("ship: follow up saved with name", "Handled by Simona" in t and "room serviced again" in t); await s.screenshot(path=S+"s_kpi.png", full_page=True)
        await s.click("[data-c=nav][data-s=share]"); await s.wait_for_timeout(1300); ok("share: QR code drawn", await s.locator("#shQr svg").count()==1); await s.screenshot(path=S+"s_share.png", full_page=True)
        # conflict: ship edits an old version while management publishes
        await s.click("[data-c=nav][data-s=program]"); await s.wait_for_timeout(300)
        await s.evaluate("(() => { const el = document.querySelectorAll('.er [data-f=title]')[1]; el.textContent = 'Welcome Lunch'; el.dispatchEvent(new Event('input',{bubbles:true})); })()"); await s.wait_for_timeout(2000)
        await m.evaluate("fetch('/api/workspace',{headers:{'x-tc':'1'}}).then(r=>r.json()).then(w => fetch('/api/program',{method:'PUT',headers:{'x-tc':'1','content-type':'application/json'},body:JSON.stringify({program:Object.assign(w.program,{guests:54}),base:w.ver,summary:'Guest count 54'})})).then(r=>r.status)")
        await s.click("#cwPublish"); await s.wait_for_timeout(600); await s.click("[data-c=publishgo]"); await s.wait_for_timeout(2200); t = await s.inner_text("#dlg")
        ok("conflict: ship is told a colleague published first", "Antonio published another version" in t, t[:300]); await s.screenshot(path=S+"s_conflict.png")
        await s.click("[data-c=publishgo]"); await s.wait_for_timeout(1800); ok("conflict: second try publishes", "Published" in await toast(s)); 
        v = await g.evaluate("fetch('/api/program').then(r=>r.json())"); ok("history: three versions published", v["ver"]==3 and v["program"]["days"][0]["events"][1]["title"]=="Welcome Lunch", v["ver"])
        # the itinerary: the ship team changes a port and its times, publishes, and guests get it
        set_df = "(a) => { const el = document.querySelector('[data-df=\"' + a[0] + '\"]'); if (el.tagName === 'INPUT') el.value = a[1]; else el.textContent = a[1]; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); }"
        before = (await g.evaluate("fetch('/api/program').then(r=>r.json())"))["program"]["days"][0]
        for k, val in (("port", "Mainz"), ("arrive", "09:15"), ("aboard", "17:30"), ("depart", "18:00")): await s.evaluate(set_df, [k, val]); await s.wait_for_timeout(500)
        await s.wait_for_timeout(1800); await s.click("#cwPublish"); await s.wait_for_timeout(600); t = await s.inner_text("#dlg"); ok("itinerary: the ship team is shown the port and time changes before publishing", "Mainz" in t and "9:15 AM" in t and "6:00 PM" in t, t[:400])
        await s.click("[data-c=publishgo]"); await s.wait_for_timeout(2200); ok("itinerary: the ship team publishes it", "Published" in await toast(s))
        d0 = (await g.evaluate("fetch('/api/program').then(r=>r.json())"))["program"]["days"][0]; ok("itinerary: guests get the new port, arrival, all aboard and departure", (d0["port"], d0["arrive"], d0["aboard"], d0["depart"]) == ("Mainz", "09:15", "17:30", "18:00"), d0)
        for k in ("port", "arrive", "aboard", "depart"): await s.evaluate(set_df, [k, before[k]]); await s.wait_for_timeout(500)
        await s.wait_for_timeout(1800); await s.click("#cwPublish"); await s.wait_for_timeout(600); await s.click("[data-c=publishgo]"); await s.wait_for_timeout(2200)
        d0 = (await g.evaluate("fetch('/api/program').then(r=>r.json())"))["program"]["days"][0]; ok("itinerary: and changes it back", (d0["port"], d0["arrive"], d0["aboard"], d0["depart"]) == (before["port"], before["arrive"], before["aboard"], before["depart"]), d0)
        # ---------- executive
        e = await ctx(1440,900); await e.goto(B+"/#crew"); await e.wait_for_timeout(1200); await e.fill("#liEmail","kim@transcend.test"); await e.fill("#liPass",code_exec); await e.click("[data-act=login]"); await e.wait_for_timeout(1000)
        await e.fill("#pwNew","Exec-test-pass-1"); await e.fill("#pwNew2","Exec-test-pass-1"); await e.click("[data-act=setpass]"); await e.wait_for_timeout(2200)
        nav = await e.inner_text("#cwNav"); ok("executive: KPIs and Insights, nothing to edit", nav.strip().startswith("KPI") and "KPIS" not in nav and "INSIGHTS" in nav and "PROGRAM" not in nav and "TEAM" not in nav, nav); ok("executive: no publish button", not await e.locator("#cwPublish").is_visible())
        t = await e.inner_text("#cwMain"); ok("executive: sees handled follow up, cannot change it", "Handled by Simona" in t and await e.locator("[data-c=fbreopen]").count()==0 and await e.locator("[data-c=fbdone]").count()==0)
        ok("executive: server refuses a publish", (await e.evaluate("fetch('/api/program',{method:'PUT',headers:{'x-tc':'1','content-type':'application/json'},body:JSON.stringify({program:{days:[]},base:3})}).then(r=>r.status)"))==403)
        await e.click("[data-c=nav][data-s=insights]"); await e.wait_for_timeout(1500); t = await e.inner_text("#cwMain"); ok("executive: Insights opens with the guest activity", "Guests opened the app" in t and "Welcome Reception" in t, t[:300]); await e.screenshot(path=S+"e_insights.png", full_page=True)
        await e.click("[data-c=nav][data-s=feedback]"); await e.wait_for_timeout(900)
        await e.hover(".tip >> nth=2"); await e.wait_for_timeout(400); await e.screenshot(path=S+"e_kpi.png", full_page=True)
        async with e.expect_download() as dl: await e.click("[data-c=fbcsv]")
        f = await dl.value; await f.save_as(SHOTS + "fb.xlsx"); xs = [[c.value for c in r] for r in __import__("openpyxl").load_workbook(SHOTS + "fb.xlsx").active.iter_rows(min_row=6)]; ok("executive: spreadsheet download, a real Excel file", f.suggested_filename.endswith(".xlsx") and len(xs)==5 and xs[0][0]=="Day" and any(r[2]=="Recommend, 0 to 10" for r in xs), xs[:2])
        await e.click("#cwAcct"); await e.wait_for_timeout(600); ok("account: shows email and level", "kim@transcend.test" in await e.inner_text("#dlg") and "Executive access" in await e.inner_text("#dlg")); await e.screenshot(path=S+"e_account.png")
        await e.click("[data-c=signout]"); await e.wait_for_timeout(1500); ok("sign out: back in the guest app", await e.locator("body.crewmode").count()==0); ok("sign out: session is gone", (await e.evaluate("fetch('/api/me',{headers:{'x-tc':'1'}}).then(r=>r.status)"))==401)
        # ---------- management: alerts after activity, remove access
        await m.reload(); await m.wait_for_timeout(2200); ok("session: stays signed in after reload", await m.locator("body.crewmode").count()==1)
        await m.click("#cwBell"); await m.wait_for_timeout(700); t = await m.inner_text("#dlg"); ok("activity: shows who published and who handled", "Simona published the program" in t and "handled a low rating" in t, t[-500:]); await m.screenshot(path=S+"m_activity.png"); await m.click("#dlg .btn.out"); await m.wait_for_timeout(600)
        await m.click("[data-c=nav][data-s=team]"); await m.wait_for_timeout(900); row = m.locator(".people tbody tr", has_text="Simona")
        await row.locator("[data-c=uoff]").click(); await m.wait_for_timeout(300); await row.locator("[data-c=uoff]").click(); await m.wait_for_timeout(1200); ok("team: remove access needs two clicks and works", "can no longer sign in" in await toast(m))
        ok("team: removed person is signed out at once", (await s.evaluate("fetch('/api/me',{headers:{'x-tc':'1'}}).then(r=>r.status)"))==401)
        await m.click("[data-c=nav][data-s=feedback]"); await m.wait_for_timeout(1300); await m.screenshot(path=S+"m_kpi.png", full_page=True)
        await m.click("[data-c=nav][data-s=settings]"); await m.wait_for_timeout(500); await m.screenshot(path=S+"m_sailing.png", full_page=True)
        print("page errors:", errs[:6]); await b.close()
asyncio.run(main())
bad=[x for x in log if not x[0]]; print(f"\n{len(log)-len(bad)} of {len(log)} checks passed"); [print("  FAILED:", n, "|", e) for _,n,e in bad]
