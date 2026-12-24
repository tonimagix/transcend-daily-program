# Browser checks

These open the real app in a real browser and use it the way guests and the team do.
The server tests are in `server/test/` and run with `npm test`.

| File | What it checks |
|---|---|
| `flows.py` | Every flow end to end: guest pages, ratings, sign in, every access level, edit, publish, team, share. |
| `steady.py` | Nothing blinks or jumps. Three-day view, city pages, install pop-up, ship time, new version. |
| `review.py` | Weak Wi-Fi: dead spot at launch, ratings without a connection, photos that fail, the offline helper. Export and saving on close. |
| `city.py` | City pages: the AI button and photo picker in the workspace, the photo gallery guests see, photos that come late or not at all. |
| `quiet.py` | The database sleeps: an open workspace and busy guests ask it nothing, and a low rating or a colleague's publish still shows within 45 seconds. |
| `legal.py` | Privacy and terms: the links at the bottom of every page, the two pages, no dashes, no tool names, and no missing fact on a release. |
| `twice.py` | Nothing is removed or changed by one click: every such button asks first, publishing and access levels ask on their own sheet. |
| `cruises.py` | More than one cruise: adding one, its own times and numbers, the comparison, taking one off the list. Official reports: made, downloaded, checked as genuine, and refused with one byte changed. |
| `swap.py` | A cruise shows only between its start and its end: the welcome page before, after and between two cruises, the swap at noon by itself with and without a connection, and the quick change of the two times. A cruise that is open before its start: on the phone the evening before, with and without a connection, and switched off and on from the workspace. |
| `eo.py` | The Event Order: an Excel file is read in the browser, only the Itinerary and Day tabs, times copied exactly. A stand-in AI marks what is for guests. Flags for everything that should be looked at. Works without the AI. |
| `weather.py` | The weather of each day: under the times of the port, in the itinerary and on the city page, in Fahrenheit and Celsius. Never an old forecast, never one for another port or cruise, nothing when the weather service is away. The local server uses a stand-in for the weather service. |
| `pulse.py` | The mid-cruise question: asked once per phone on the middle day and the day after, five faces, one optional line after a low answer, closed only by its Close button (no swipe, no tap beside it), never twice, never on a team device or the demo link. The answers in the KPIs, the comparison and the spreadsheet, and the day set or switched off per cruise. |
| `long.py` | A long comment: room for 10,000 characters, a counter near the end of that room, and a text that is too long is not sent and not cut, the guest is told by how much. |
| `lock.py` | A phone belongs to its cruise: tied mid cruise, the thank you page from the minute the cruise ends, nothing of the next cruise, Leave a review for 48 hours filed under the guest's own cruise, the server's 48 hour rule, new guests, early arrivals, team devices, phones from before the rule, a later cruise that starts early, a replaced cruise, free again after 30 days, small phones. |
| `dayphoto.py` | The photo of a day: the ship's own photo first, else the first photo of the city page with its credit, in the day header, the itinerary and the workspace; the team's choice wins; a photo that does not arrive leaves the brand image. |
| `design.py` | Measured, on 13 screens from the smallest phone to a wide monitor, a folding phone closed and open: times never touch the lines, the three dates stand on one line, now comes before the weather, no grey strips; in the workspace on a phone nothing covers Publish. |
| `nudge.py` | The end of the cruise: the survey opens by itself from two days before the last day and stays until it is sent (no Close, no menu), keeps the place and the answers when the app is opened again, shows a word of thanks above every question; where it never shows; phones, larger text, a laptop. |
| `guests.py` | The guest list and the guest sign in: Excel read in the browser, a stand-in AI for other files, checking and saving, any part of the name with typing mistakes, two guests with one name, staying signed in, which cruise a guest belongs to, the late review only once per guest, who took part, a room change, names deleted after 30 days. |
| `ship.py` | The link of one cruise (before its start, while another cruise runs, between the two, from its start, after it), the location of the ship with Walk to the ship and Get an Uber, the search for the point on the map, and both in the workspace. |
| `ships.py` | Two cruises at the same time on two ships: the code on board, the question for the ship, the name that finds the ship, the crew, ratings filed on the right ship. The workspace: choosing the ship, the KPI of the whole fleet, moving a person to another ship, a ship without a cruise. A crew member gets not one word about another ship, on the pages and in what the server sends. One ship alone: nothing new is asked. |
| `brand.py` | The client brand: logos of every kind made ready in the browser, colors that can always be read, the double question before guests see it, the guest pages on four screens, private until the sign in, and the way back. |
| `after.py` | After the cruise: the office makes the guest survey link and the client survey link, each with its last day and after a second click. The guest link opens the survey of the app at home and its answers count; the client page with its four questions on three screens; what the office, an executive and the ship team see; a new last day, a day that has passed, a closed link. |
| `survey.py` | What guests can send: quick feedback from the speech bubble at the top on any day, and the survey of the last days, reached from the pop-up and from the speech bubble, never from a banner. One question at a time, with back, skip, a line after a low answer, and going on later. One survey per phone. On the KPI page and in the official report: one guest, one follow up. |
| `assist.py` | The assistant on the live site, with a written script in the AI's place: one sentence changes every day, several tools in one answer, files read in parts, guest tabs never opened, the ship and its notice, cards that need two clicks, publishing only by a person, Undo per cruise, a slow or lost connection. |
| `voyage.py` | The whole sailing hour by hour on a guest phone: Happening now, countdowns, three days at the top, American times, city pages, photos. |
| `old_links.py` | Old links and printed QR codes open the daily program. |
| `sizes.py` | Eight screen sizes, normal and larger text: nothing runs off the screen. The team workspace too, every tab from the smallest phone to a laptop. |
| `access.py` | Accessibility on every screen (axe-core), tap sizes, and loading on a slow phone connection. |
| `offline_helper.test.mjs` | What `site/sw.js` answers when the network is fast, hanging or gone. |

## Run them

```
pip install playwright pillow openpyxl
playwright install chromium
npm install --no-save axe-core
sh tests/browser/run.sh
```

Each file starts from a fresh local database, so start `node server/dev.mjs` again before running one by hand.
Screenshots and downloads land in a temporary folder. Set `TC_SHOTS` to choose another one.

The app sends a content security policy that forbids `eval`. Playwright's `wait_for_function` with a text condition uses it,
so the checks ask in a loop instead (`until` in `review.py`).
