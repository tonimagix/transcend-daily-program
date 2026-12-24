# Transcend Connect Daily Program

The guest daily program for the Transcend ships, the team workspace behind it, and the server that connects them.
Everything runs on GitHub and Netlify. Nothing else.

## What is in here

| Folder | What it is |
|---|---|
| `site/` | The app guests and the team open. Plain files, no build step. |
| `site/index.html` | Guest app: program, itinerary, quick feedback, survey, add to home screen. Phone first, with its own laptop layout. |
| `site/crew.js`, `site/crew.css` | Team workspace: edit and publish, alerts, KPI, team, share. Loaded only after sign in. |
| `site/brand.js` | From the logo of a client to colors that can be read. Used by the workspace and by the server. |
| `site/client.html` | The survey of the client who chartered the ship. A page of its own, opened by its link. |
| `site/eo.js` | Reads an Event Order (Excel) in the browser: the Itinerary tab and the Day tabs. Loaded only when the team chooses a file. |
| `site/program.js` | The cruise that ships with the app. Guests see it until the team publishes from the workspace. |
| `site/ports.js` | The city pages behind the itinerary: a short lead, facts and sights for each port. Loaded when the itinerary is built. |
| `sailings/` | Every sailing file kept by date. Not published. |
| `netlify/functions/api.mjs` | The server. Everything under `/api/`. |
| `server/` | Sign in and database helpers, the shelf beside the database (`box.mjs`), which cruise shows when (`cruises.mjs`), the weather of each port (`weather.mjs`), the official reports as PDF (`report.mjs`), the local test server, and the server tests. |
| `netlify/database/migrations/` | Database tables. Netlify applies them on deploy. |
| `tests/browser/` | The app used in a real browser, the way guests and the team use it. Not published. |

## Access levels

| | Ship team | Management | Executive | Admin |
|---|---|---|---|---|
| Edit the program and publish to guests | Yes | Yes | No | Yes |
| Feedback (KPI). The ship team sees this page as Feedback, everyone else as KPI | Yes | Yes | View only | Yes |
| Mark low ratings as handled | Yes | Yes | No | Yes |
| Share the app: code and link | Yes | Yes | No | Yes |
| Add a cruise, set its dates, take it off the list | No | Yes | No | Yes |
| Compare cruises | Yes | Yes | View only | Yes |
| Official report: guest feedback | Yes | Yes | Yes | Yes |
| Official report: guest insights | No | No | Yes | Yes |
| Add people and set their level | No | Yes | No | Yes |
| Insights: what guests open and tap | No | No | View only | Yes |
| After the cruise: make, change and close the two survey links | No | Yes | No | Yes |
| Read what the client answered | No | Yes | Yes | Yes |
| Client brand of a cruise, the list of ships | No | No | No | Yes |
| Give or remove admin access | No | No | No | Master admin only |
| Enter, test, replace or remove the Claude API key | No | No | No | Master admin only |

### Admin and master admin

- There is exactly one master admin: the first admin of the app. The database refuses a second one. This access cannot be lowered or removed.
- Admins can be several. They cannot remove, lower or reset each other, and they cannot touch the master admin. Only the master admin does that.
- Only the master admin gives admin access.

### The Claude API key

- The master admin enters one Claude API key on the Team page. It powers every AI feature: the assistant, city pages, the Event Order import, guest lists, the ship location and FraudProt.
- Before it is saved the key is checked with Claude. Saving, testing, replacing and removing each ask for the master admin's password again.
- It is stored encrypted (AES-256-GCM, `server/vault.mjs`). The secret that opens it is the Netlify setting `TC_VAULT_KEY`, or `TC_SETUP_CODE` when that one is not set. If that setting is ever changed, the key must be entered again.
- The key is never sent to a browser, a report or a log. The workspace shows its last four characters only.
- While no key is saved, or while Claude refuses it, the AI falls back to `TC_CLAUDE_KEY` and then to Netlify's AI gateway, so the buttons keep working. The card on the Team page says which one is in use.
- That backup has a switch on the same card, for the master admin only. Off: the AI runs on the key of the master admin and on nothing else. It can only be off while a key is stored. To cut the old key off for good, also delete `TC_CLAUDE_KEY` in the Netlify settings.

The ship team works on one ship and sees nothing of the others. Management, executives and the admin have the whole fleet (see "Several ships").

The server checks the level on every request. The browser is never trusted.

## Sign in

- Every person has an email and a password. Passwords are stored as scrypt hashes.
- Management adds a person and gets a one-time code to hand over. The person must choose a password at first sign in.
- Eight wrong tries lock that email for 15 minutes.
- First login, which becomes the admin: open `/#setup` and enter the setup code stored in Netlify as `TC_SETUP_CODE`. It works once.

## What guests see

- Only while their cruise is running (see "Cruises by date"). Before it starts and after it ends: the welcome page, with nothing of any cruise on it.
- The team can open a cruise for guests before its start. Until its first day the page then says when the cruise begins, and on the day before it offers tomorrow's program.
- During the cruise always three days: yesterday, today and tomorrow, by the ship's calendar. Today is marked and opens first. The workspace always shows every day.
- On the first day "yesterday", and on the last day "tomorrow", lie outside the cruise and have no program. They say when the cruise began or ends (`offDay()` in `site/index.html`).
- The day follows the ship's clock (`TZ` in `site/index.html`, Europe/Berlin), not the phone's. A phone still on home time shows the right day.
- A new day arrives by itself at midnight ship time. After 20 minutes away the app opens on today again.
- Itinerary: every port of the sailing. Choosing a port opens its city page from `site/ports.js`. A port without an entry shows its times only.
- These are rules of the screens. The cruise that comes with the app is a file every phone downloads (`site/program.js`). A cruise the team adds in the workspace is sent to phones only while it is running.

To add a port by hand: one entry in `site/ports.js` under the same key the photos use (`wurzburg` for Würzburg).
Facts only, checked against a source. No opening hours, no prices, no businesses.

### City pages with the AI button

In the workspace every day has a **City page** block. One button does two things:

1. **Photos.** The browser searches Wikimedia Commons, the free picture library behind Wikipedia (`findPhotos()` in `site/crew.js`): its "Quality images" first, then a plain search. Only landscape photos, large enough, under a license that allows use with the photographer's name. Maps, flags and coats of arms are left out.
2. **Text.** The server asks an AI model for one sentence, four facts and four or five sights, and for the numbers of the photos that best show the place (`writeCity()` in `netlify/functions/api.mjs`).

The team reads the text, changes what it likes, clicks photos in or out (six at most), and publishes with the program.
Guests open the page from the itinerary. Several photos stand side by side, one on screen at a time, each with its photographer and license.
Under every place worth seeing there is an **Open in Google Maps** button. One tap opens Google Maps with walking directions from where the guest stands: the app on a phone that has it, the browser otherwise. The daily program stays open underneath.
A city page made here comes before the built-in one in `site/ports.js`.

- The built-in places in `site/ports.js` carry the number Google Maps knows them by (its place ID), so the pin is exact. Places the team or the AI wrote are looked up by name, port and country, so the name should be the one found on a map (`mapLink()` in `site/index.html`).
- Insights counts which places guests opened in Google Maps.
- The AI has two doors (`doors()` in `netlify/functions/api.mjs`).
  - **Your own Claude API key.** Set it in Netlify under Project configuration, Environment variables, with the name `TC_CLAUDE_KEY`, marked as a secret. The app asks Claude directly and the cost goes to that Claude account. A new deploy is needed after the variable is added or changed.
  - **Netlify's AI Gateway.** Needs no account and no key. Each page costs a small fraction of one Netlify credit.
  - The own key is asked first. If it is wrong, out of credit, busy or unreachable, Netlify's door answers, so the button keeps working. The key is never in the code, never sent to a browser and never part of an answer.
- At most 40 AI city pages in 24 hours (`AI_DAY`).
- If the AI is not switched on for the site, the button still finds photos and says so.
- The model is told to answer directly, which takes about two seconds. If that way of asking is refused or the answer is cut short, it is asked again with more room, then an older model is tried (`AI_TRIES`). One press never waits longer than 24 seconds.
- The page carries the port it was written for. If the day's port is renamed, guests get the built-in page again and the workspace says so.
- Wikimedia adds a tracking tail (`?utm_...`) to the addresses it hands out. It is cut off before a photo is checked or stored.
- Weak Wi-Fi: these photos come from outside and are not kept by the offline helper. The ship's own photo of the port lies underneath and shows until they arrive, or stays if none does. A photographer is named only once the photo is on screen.
- Only photo addresses on `upload.wikimedia.org` and `thumb.wikimedia.org` can be stored. The site rules in `netlify.toml` allow those two outside addresses for pictures, and `commons.wikimedia.org` for the search.
- The AI can be wrong. Nothing it writes reaches guests until a person on the team has published it.

### Show a moment of the sailing

`/?as=2026-12-07T14:30` shows the guest app as it will look at that ship time.
A small "Preview" label says so, tap it to hide it. Nothing is counted in Insights while it is on.

- On a device where a team member has signed in, any moment works.
- On every other device only the moments listed under `demo` in the sailing file (`site/program.js`) work. Those are links to send to someone, to show the app in the middle of the sailing. The Magic sailing lists one: December 7 at 2:30 PM.
- Guests who do not have such a link see the real day, as always.

### The guest list and the guest sign in

A cruise with a guest list opens only for its guests. Without a list everything works as before, with the phone lock.

- **The list.** Cruises, Guest list (management and admin). An Excel manifest or rooming list is read in the browser
  (`site/guestlist.js`), in both layouts the team uses. A PDF, a photo or a table it cannot read goes to the AI (`READ_RULES`),
  after email addresses and long numbers are taken out of the text. A photo goes as it is. Only names and stateroom numbers are
  kept. The team checks the list, then saves it with two clicks.
- **Signing in.** Any part of the name with the stateroom number, typing mistakes forgiven (`match()` in `server/guests.mjs`). "301s" is
  301, "205-207" is either of the two. Two guests with the same name in one stateroom are asked who they are. After three wrong
  tries the app says to ask at reception. The phone stays signed in, on any network.
- **The app knows the cruise.** It looks through every cruise with a list: the running one, the ones that ended, the coming ones. A
  guest of a cruise that is over gets the thank you page, with Leave a review for 48 hours, and only if this guest has not left
  one, on any phone. So the sign in takes the place of the phone lock.
- **Who took part.** The KPI page and the official report show how many guests signed in, answered the mid-cruise question and the survey.
  The team can open the list of names. It says that a guest answered, never what.
- **Where it lies.** On the shelf beside the database, so a sign in never wakes it. 30 days after a cruise the names are deleted by
  themselves (`netlify/functions/sweep.mjs`, once a day). The numbers stay. A review that was sent with a name keeps that name.
- **The program is protected on the server:** without the word a phone gets at sign in, `/api/program` gives no program.
- **The home screen icon of an iPhone** starts with an empty memory, so the guest signs in there once more.

### The link of one cruise

`/?c=<cruise>` is the link to send to guests before they are on board. The Share page of the workspace shows it for the open cruise,
with its own QR code. The general address always shows the cruise that is running, so it is the wrong one to send the day before.

- **Before the start:** "Your cruise starts tomorrow", the port, where the ship is and how to get there. Never the program (unless the
  team opened the cruise early, then its eve with tomorrow's program). Also while another cruise is still running.
- **From the start:** the daily program, on the same phone, by itself.
- **The phone belongs to that cruise** from the moment the link is opened, and asks the server for it by name (`/api/program?c=`).
- **The icon on the home screen** carries the cruise in its address (`/api/manifest?c=`), because on an iPhone the icon starts with
  an empty memory.
- A link nobody knows, or of a cruise that is long over: the app works as without it.

### Where the ship is

Every day can have a location: a map link, the place in your own words (a pier, a landmark, a street), or both (Program, Where the ship is). Words the map does not know go to the AI, which turns them into names the map can search. It never gives the point itself, and the team checks the pin. Find it looks for the exact point
(`server/place.mjs`): in the link itself, behind a short Google Maps link, or for an address in OpenStreetMap's public search. The
team checks the pin, then publishes.

- Guests see those words with **Walk to the ship** (Google Maps, on foot) and **Get an Uber** (Uber with the ship as the destination),
  on today, tomorrow and on the page before the cruise. Both fields empty: guests see nothing.
- Without the exact point there is no Uber button, because Uber needs it. Nothing is ever guessed.

### The weather

Every day from today on shows the weather of its port: the high and the low in Fahrenheit and Celsius, how it feels,
the day in a few words, what to wear, sunrise and sunset. It stands under the times of the port on the day page, as a
short line under each port in the itinerary, and on the city page.

- **Where it comes from.** The open forecast of Germany's national weather service (Deutscher Wetterdienst), read
  through Bright Sky (brightsky.dev). No account, no key, free for a company. The license asks that the source is
  named: the app names it under every forecast and in the disclaimer. It reaches about nine days ahead and covers the
  ports of the neighboring countries too.
- **What the app adds.** One summary per day and the words on what to wear, by fixed rules (`server/weather.mjs`).
  No AI writes them. Sunrise and sunset are worked out from the calendar and the place.
- **Never wrong on screen.** A day that is over, a port the app does not know, a forecast for another port or older
  than 18 hours: no weather is shown. When the weather service is away the last forecast stays for half a day.
- **Cost.** None. The server asks the weather service every three hours at most, whatever the number of guests, and
  never wakes the database for it.
- **A port without weather.** Its place is missing in the list `PLACES` in `server/weather.mjs`. One line adds it.
- **Switch it off.** Set `TC_WEATHER` to `off` in Netlify (Project configuration, Environment variables) and
  deploy. The weather is gone from the app, nothing else changes.

### The mid-cruise question

Once per cruise the app asks every guest one thing: "Are you enjoying your journey?" Five faces, each with its word,
from Not at all to Very much. One tap answers it.

- **When.** On the middle day of the cruise: day 4 of 7 or 8, day 5 of 10. On a cruise of up to 8 days it is asked on that day
  only, 24 hours. A phone that has not answered is asked once more on the next day only on longer cruises (`pulseEnd()`): two days
  on a cruise of 9 to 11 days, three days on 12 or more, never longer. It stops when the survey of the last days begins. Never on
  the last day, and never on a cruise of fewer than four days.
- **Once.** After an answer it does not come back. Closed without an answer, it comes back on the next day.
- **Only its Close button closes it.** A swipe, a tap beside it, the back gesture or the Escape key do nothing, so it
  is never closed by accident. If a browser still closes it on its own, it comes back on the next visit. It waits while another sheet is open or the guest is typing, and it comes instead of the "get the app"
  bar, never on top of it. It does not show on a team device, on the demo link or on the welcome page.
- **A low answer.** Not at all, Not really and It is okay open one optional line: what can we do better. Not at all
  and Not really count as open follow ups, like a rating of 1 or 2 stars, and the team marks them as handled.
- **No name.** The answer carries the day and the port, no name and no stateroom.
- **Would you recommend us.** The thank you after the answer also asks "How likely are you to recommend Transcend to a
  friend?", 0 to 10, once per phone and cruise (the same question that follows a star rating).
- **Combined result.** On the KPI page and in the official report quick feedback, the mid-cruise answers and the survey stand
  side by side, with all of it combined: the average of every quick rating, every mid-cruise answer and the overall rating
  of every survey (all are 1 to 5).
- **Where the numbers are.** On the KPI page in a block of its own: the average answer, the share of Yes or Very
  much, how many guests answered, and how they answered. In Cruise by cruise as the column Mid-cruise. In the official
  report as its own section. The answers are kept apart from the star ratings: they are not part of the average
  rating or of satisfaction.
- **Move the day or switch it off.** Cruises, This cruise, Mid-cruise question: the middle day, a day you choose, or
  Do not ask. It is part of the draft, so publish.
- **Switch it off everywhere at once.** Set `TC_MIDCRUISE` to `off` in Netlify (Project configuration, Environment
  variables) and deploy. Every phone stops asking within a few minutes, on every cruise. For one cruise the setting
  above is quicker: it needs no deploy.
- In the code and in the database the answers have the kind `pulse`.

### The assistant in the team workspace

The bar at the bottom of the workspace. The team says what it needs in plain words, for one event or the whole cruise, and
may attach files. The assistant does it on the draft, checks its own work, lists every change, and offers Undo.

- **It works in steps.** The server asks Claude for the next step (`/api/assist`), the browser does it on the open draft and
  reports back, until the work is finished. So no single request is long, and work over ten days is no problem.
- **What it can do.** Events, whole days, day notes, times, photos, the ship's location and the notice for guests, city pages,
  cruise settings, new cruises, opening another cruise, reading feedback, insights, guests and the team. The list of tools and
  the rules are in `server/assist.mjs`, what each tool does is `DO` in `site/crew.js`. A test checks that the two match.
- **What needs a person.** Publishing, the guest list, follow ups, the team, taking a cruise off the list, throwing away the
  draft and official reports are only prepared. The person gets a card and confirms it.
- **Access.** Each level gets only its own tools, and every tool uses the same requests as the buttons, which the server
  checks. View-only people get answers, never changes.
- **Files.** Read in the browser. A long file is not cut: the assistant gets its list of sheets or pages and reads what it
  needs. Sheets with guests on them (manifest, rooming list) are not opened. The Guests page reads those.
- **The model.** Claude Opus 5.5 at medium effort. If it is busy, Claude Haiku 5.5 stands in. Opus 5.5 refuses requests that
  switch its thinking off, so never send `thinking: disabled` to it.
- **Limits.** 150 questions in 24 hours (`ASSIST_DAY`), and 1,200 single steps (`ASSIST_STEPS`).
- It shows only when the site has an AI connection (`TC_CLAUDE_KEY`, or Netlify's AI gateway).

### The photo of a day

- The team's choice in the Photo field of the day comes first: one of the ship's own photos, or Brand image.
- On Automatic, a port shows the ship's own photo of it.
- A port without one shows the **first photo of its city page** (Wikimedia Commons, chosen by the team in the
  workspace): on top of the day, in the itinerary and in the workspace. The photo carries its photographer and license.
- To change which photo that is, the team takes the first photo out of the city page: the next one moves up.
- A photo that does not arrive (weak Wi-Fi) leaves the brand image.

### A phone belongs to its cruise

Guests are not signed in, so the phone itself remembers which cruise it was on. That keeps two groups of guests apart on
a turnover day, on any network and in any country.

- **Tied.** The first time a guest phone shows a cruise before that cruise's last day, it remembers the cruise, when it
  ends, its number of days and its last port (`tc-daily-program-v6-mine` on the phone).
- **During its cruise** the phone shows that cruise, also when a later cruise has already started.
- **From the minute its cruise ends** the phone shows "Thank you for sailing with us" and nothing of any other cruise:
  no program, no itinerary, no feedback page, no Team link, no "get the app" bar.
- **For 48 hours** (`LATE_HOURS`, the same number in the guest app and in the server) the page has one button, Leave a
  review. The review is filed under the guest's own cruise, on its last day and port. One per phone.
- **After 48 hours** there is no button. The server refuses a review of an ended cruise that was written later than
  that (410). A rating written on board that reaches the server late is still taken: the moment it was written counts.
- **After 30 days** (`TIE_DAYS`) the phone is free again.
- **Not tied:** a phone that first opens the app on a cruise's last day (most likely a guest who arrives early for the
  next cruise), team devices, the demo link. A phone that clears its browser data forgets its cruise.
- **A cruise replaced mid sailing.** If the team publishes another cruise for the same days, phones follow it. Only a
  cruise that starts on or after the last day of the phone's own cruise counts as a later one.
- **Phones from before this rule** kept the cruise they showed. If that cruise is over and the phone answered or closed
  the mid-cruise question, or was reminded of the review before the last day, it counts as a guest of that cruise.

### What a guest writes is never cut short

A comment has room for 10,000 characters, about 1,600 words (`TEXT_MAX` in the guest app and in the server). From 8,000
characters a counter shows how much room is left. A text that is too long is not sent and not cut: the guest is told by
how many characters, and keeps every word in the box. In the official report a long comment runs on to the next page.

### Screens and sizes

- **Phone (up to 639 px).** What matters now comes first: photo, title, port times, then "Happening now", then the way back to the
  ship, the weather and the note, then the program. The pieces stand in the page in another order (a laptop needs that); the order
  on screen is set with `order` in the style sheet.
- **Folding phone opened, tablet, phone on its side (640 to 999 px).** Two columns over the whole width, tabs at the bottom.
- **Laptop (from 1000 px)**, and a wider page from 1700 px (`--wide`).
  The photo takes the height that is left, so the times of the port are on the first screen, also at 1366 x 650. While the guest
  reads down, the times, the weather and the note stay beside the program. Sign in: the water fills the left half. Health starts
  on the same edge as the program. In the workspace every page has the same width and ends on the same edge.
- **Sign in, welcome, thank you** stand on the brand's water (`.hero`, `.closedpg`, `.done`).
- **Workspace on a phone.** With nothing to publish only the assistant is at the bottom. With a change, Publish takes the bottom and
  the assistant stands above it (the class `dirty` on `#crew`). The events come before the settings of the day.
- `tests/browser/design.py` measures all of this, with the widest times there are, on 13 screen sizes.

### Letters and colors

The brand guidelines, chosen by Antonio on December 22, 2026: Georgia for titles, Calibri for the rest, regular and italic only,
Midnight Blue `#081A3D`, Butter Yellow `#F8E092`, white.

- `TC Serif` and `TC Sans` use Georgia and Calibri where the device has them. Everywhere else the open twins with the same widths
  load from `site/fonts/`: Gelasio and Carlito, both free to use (SIL Open Font License). Calibri is a small typeface, so it is drawn at 112 percent.
- `TC Figures` gives titles numbers of one height, because the numbers of Georgia hang below the line.
- The PDF reports carry the twins inside (`server/report-assets.mjs`), the Excel files name Georgia and Calibri.
- After a change to a font file, raise the cache name in `site/sw.js`.

### What guests can send

There is no Feedback button in the menu. Guests send feedback in three ways, and all of it lands on the KPI page.

1. **Quick feedback, any day.** The speech bubble at the top of every page (and the band under the program) opens a sheet: 1 to 5
   stars, what it is about, a few words. No name. What a guest began stays on the sheet when it is closed in between.
2. **The mid-cruise question.** See above.
3. **The survey, in the last days.** Two days before the last day the survey opens by itself, a moment after the app does, and
   stays until the phone has sent it. A cruise that ends on the 12th: the 10th, the 11th and the last morning.
   On a short cruise it starts on the day before the last (`endFrom()`).

The survey is a wizard: one question on the screen at a time (`ASK` in `site/index.html`), with Back, Skip and "Question 3 of
10". Three stars or more move on by themselves, one or two stars first open a line, "What could we have done better?". The
answers stay on the phone until they are sent, so a guest can stop and go on later. It asks for stars on six areas (`AREAS`: Cleanliness, Food and dining, Service and crew, Stateroom, Entertainment,
Excursions), the cruise overall, "would you recommend us" from 0 to 10, and one comment. The guest decides at the end: with my name,
or anonymous. Only the overall stars and that decision are needed. One survey per phone. The same names stand in `site/index.html`
and in `netlify/functions/api.mjs`; change them together.

- **How it is stored.** The phone sends one message (`kind: "survey"`). The server stores one row for each answer, held together by
  `grp`. The overall rating is a star rating with the topic "The whole cruise", as the review always was, so cruises before and
  after the survey can be compared. The six areas have the kind `survey` and are not part of the average rating.
- **One guest, one follow up.** All low answers of one survey are one follow up and are handled together.
- **Recommend counts once.** A phone that answered the question mid cruise and again in the survey sends the same random number: the
  newer answer replaces the older one.
- **The name** is shown to the team in the workspace and in the spreadsheet, never in the official report.
- **It opens by itself and stays.** No Close button, no menu, no feedback bubble: until the survey is sent, the app shows the
  survey (`nudgeDue()`, `maybeNudge()`, the class `svlock`). Every question but the overall stars can be skipped. A guest who puts
  the phone away finds the survey at the question where they stopped, with the answers kept. It waits while a sheet is open or the
  guest is typing. Not on team devices, crew sign in, the demo link or the welcome page. Quick feedback does not count as the survey.
- **A word on the way.** Above every question stands one short line (`CHEER`): what this is and how long it takes, "You are
  halfway there." at question 6, "Last question. Thank you for your time." at the end.
- **Switch it off everywhere.** Set `TC_REVIEWNUDGE` to `off` in Netlify and deploy. The survey then no longer opens by itself, and
  guests reach it from the feedback bubble.
- **After the cruise.** The button on the thank you page opens the same survey for 48 hours.

### Add to home screen

The pop-up never shows inside the installed app. It also stays away once the phone reports the install, once the app has been opened from its icon (`?app=1`), or once the guest answers "Done, it is on my phone".

### Weak Wi-Fi

A river ship loses its connection in locks and under bridges. The app is built for that.

- The app keeps asking for the newest program: every 90 seconds, when it comes back to the front, when the phone is online again. A failed first try does not stop it.
- A rating is written down on the phone first and stays there until the server confirms it. The guest is told when it is waiting. Each rating carries a random number, so it is stored once even if it arrives twice.
- `site/sw.js` saves the first screen (page, sailing, fonts, logo) when the app is first opened, and each photo when it is first shown. If the network does not answer within 3.5 seconds, the saved page opens.
- A photo that does not arrive is replaced by the brand image and fetched again on the next look.
- A port typed as Nuremberg or Wuerzburg is the same port, with the same photo and city page: `SAME` in `site/index.html`.

Works on iPhones with iOS 15.4 or newer and on any Android phone with a current browser.

### A new version

The server sends the deploy id with the program. An open app that sees a new id reloads itself once, at a quiet moment: no sheet open, nobody typing, no rating half written, nothing unsaved in the workspace.

## Privacy, terms and disclaimer

At the bottom of every guest page stand three quiet links: **Privacy**, **Terms of use** and **Disclaimer**. The texts are in `site/legal.js`, in plain words, and describe what the app really does. If the app changes what it collects, change that file with it.

- Live now is the general version: no company name, no address, contact through the front desk on board.
- Still to come is the version read by the company's legal counsel. It names the company, its address and a contact, and says how long ratings and counts are kept. `site/legal.js` explains how to fill those in. A value left empty shows as a marked gap and `tests/browser/legal.py` fails, so a gap never reaches guests by accident.
- The texts name no tool the app is built with. They do name what a guest's phone talks to: Google Maps, the public media library the photos come from, and the health partner.

## Insights

The guest app counts what is opened and tapped: sections, days, events, city pages, the install pop-up, the Health button, ratings sent.
No name, no stateroom, no location. Each phone makes up a random number once, so it is counted once.
Devices where the team has signed in are left out, and so are browsers that ask not to be tracked.

## Several ships

Transcend Connect was the first ship, and everything that was here before there were others belongs to it: no cruise, guest list,
rating or link was changed or moved (`20261222230000_ships_and_brands.sql` only adds tables and columns).

- The ship of a cruise, and its client brand, stand beside the program in the table `cruise_meta`. No line there means: Connect, in the
  Transcend look. Publishing a program never touches it.
- **Guests.** Every ship has its own address and QR code: the plain address is Connect, `/evolve` and `/create` are the others (a ship
  added later gets `/?s=<id>`). The page for its code is Share, with that ship open. The phone keeps its ship for 30 days.
- A phone that opens the plain address while several ships sail: if every running cruise has a guest list, the sign in finds the ship by
  the name and the stateroom, and asks only when both fit on two ships. If one of them has no guest list, the phone asks for the ship, once.
  A phone that already belonged to a running cruise is on Connect and is not asked.
- While only Connect sails, the answers of the server are word for word what they were before (`shipBits` in `api.mjs`), and the phone sends the same requests.
- **Ship team.** Every ship is a workspace of its own, with a crew of its own. A crew member has exactly one ship and gets nothing of any other,
  not even its name: no cruise, guest, rating, report or activity. The server checks it on every request (`full`, `home` and `mine` in `api.mjs`),
  and `ships.py` reads everything the server sends to a crew member. Everyone who was in the ship team before belongs to Connect.
- **Office.** Management, executives and the admin have the whole fleet. They choose the ship at the top, before the cruise. On the Team page the people
  stand under their ship, and a crew member moves to another ship with one choice and one question. It counts from the next click on the other side.
- **KPI of the fleet.** KPI, Whole fleet: all ships together, ship by ship, and every cruise with its ship. Also as an Excel file.
- A cruise can move to another ship, with everything it has, but not while guests see it.
- Every ship has its own crew code. The one of Connect kept its place on the shelf.

## The client brand

The admin can give one cruise the look of the client who chartered it: Cruises, Client brand.

- The logo is made ready in the browser: a plain background comes off (also inside letters), the empty edge is cut, an SVG becomes a picture. The server takes only a PNG.
- The colors come from the logo (`palettes` in `site/brand.js`). With the AI switched on it adds up to three more suggestions, at most 40 logos a day.
- A brand has two colors, like our own: a dark one for text and buttons, a light one for the header and highlights. Whatever is chosen,
  the server makes it readable: white on dark at least 7 to 1, dark on light at least 5.5 to 1.
- The logo stands on the light color, on white or on the dark color, whichever shows all of it. The admin can change that.
- Guests of that cruise see it everywhere: sign in, pages, header, app icon, browser bar. The letters stay ours, and so do the workspace, the reports and every other cruise.
- "Only signed in guests" keeps the client private: before the sign in the page is ours, and the server does not send the name.
- It counts as soon as it is saved, after a second click, without publishing the program. "Back to the Transcend look" takes it away again.

## After the cruise: two survey links

On the Share page of a cruise the office makes two links, and chooses for each the last day it is open (to the end of that day, ship time).
Nothing is made, changed or closed by one click.

- **Guest survey.** The link of the cruise with a key (`/?c=<cruise>&r=<key>`), to send by email or WhatsApp. It opens the end of cruise survey
  of the app by itself, also long after the 48 hours every phone has. The answers are ordinary survey answers: they count in the KPI of the
  cruise. A phone without the key is told nothing and can send nothing after the 48 hours. A new last day keeps the link that was sent out.
  The ship team sees this link on its Share page, to hand it on, and cannot change it.
- **Client survey.** For the client who chartered the ship: `/client?k=<key>`, the page `site/client.html`. Four questions at most, written by
  the office, each answered with stars, a number from 0 to 10, or a few words. The questions of the last client survey are offered as the
  standard for the next cruise. The answers have a table of their own (`client_answers`) and a block of their own on the KPI page, for
  management, executives and the admin. They are never mixed into the guest numbers. Every answer keeps the question it was given to.
- Guests and clients never wake the database: the links live on the shelf (`rv/<cruise>`, `ask/<key>`), and an answer of a client waits there
  (`in/cl/`) until the office looks. A closed link, or one of a cruise taken off the list, opens nothing from that moment.

## Cruises by date

The site holds any number of cruises. Each one has a first day, a start time on that day and an end time on its last day
(ship time, `Europe/Berlin`). The standard is the swap at noon: a cruise starts at 12:00 PM on its first day and ends at
12:00 PM on its last day. A new cruise comes with these times. Without times a cruise runs from the start of its first day
to the end of its last.

**Guests see a cruise only between its start and its end.** One rule, the same on the server (`server/cruises.mjs`) and on
every phone (`running` in `site/index.html`):

1. The cruise that is running. If two run at once, the one that started later.
2. No cruise is running: the welcome page. No schedule, no itinerary, no cruise name. It says when the daily program opens, if a next cruise is known.

So a guest never sees the program of a cruise that is over, or of one that has not begun.

**One exception, set by the team per cruise: open before its start** (`early` in the program). While no cruise is running,
guests already see the next cruise if it is that one. A running cruise always comes first, and only the very next cruise
can be open early, never one behind it. Before its first day the page says when the cruise begins (`offDay()`), with the
itinerary, and on the day before with tomorrow's program. The cruise still starts at its start: its numbers count from there.
The choice is in **Change times** ("Guests see it: From its start / Before its start too") for a cruise that has not started.

Example, the day one cruise ends and the next begins, both at 12:00 PM: until 11:59 AM guests see the old cruise, from 12:00 PM the new one.
If the new cruise starts at 11:30 AM, it is on from 11:30 AM. One field on the new cruise moves the swap.
If it starts at 1:00 PM, guests see the welcome page between 12:00 PM and 1:00 PM.

- The swap happens by itself on a phone that has the app open: with a connection it asks the server in that very minute, without one it decides by its own clock.
- While a phone can reach the server, the server decides. If the team moved a start time, a phone does not open that cruise early from the file it came with, also not when it is opened again without a connection.
- The team adds a cruise on the **Cruises** tab (management and admin). It starts as a draft. Guests see nothing of it until it is published and its time has come.
- **Change times** in the list of cruises opens two fields: starts at, ends at, and for a cruise that has not started the choice to open it before its start. Saving publishes only that, at once, and the draft of that cruise gets the same.
- Every cruise has its own draft, its own versions, its own ratings, usage counts and reports. The bar under the tabs says which cruise is open and from when guests see it.
- A cruise can have an **internal name** (the client or the group). The team sees it in the lists, the KPI page and on reports. It is never sent to a guest phone.
- **A cruise counts from its start.** Ratings and usage counts sent before that moment (a test the day before, say) stay in the database but are not part of the numbers of that cruise.
- The cruise that comes with the app (`site/program.js`) is in the list from the first minute, also before anyone has published.
- Taking a cruise off the list (management and admin, two clicks) hides it from guests and from the lists. Its data stays. The cruise guests see right now cannot be taken off.
- **Cruise by cruise** on the KPI page puts every cruise on one line: ratings, average, satisfied, recommend score, low ratings, and for executives and the admin devices and opens. Up and down compare each cruise with the one before it.
- A link with a shown moment (`?as=`, see "Show a moment of the sailing") follows its own clock, so it opens the cruise on any day.

## The Event Order

The team keeps every cruise in an Event Order, an Excel file with an Itinerary tab and one tab per day. On the **Cruises** tab,
"Choose the Event Order" builds the program of the open cruise from that file, as a draft.

- **The file is read in the browser** (`site/eo.js`) and never uploaded. Only the Itinerary tab and the Day tabs are opened. A tab with people on it (Manifest, Rooming List, Profiles), any other tab and any hidden tab is never opened.
- **What is in the file is copied, not interpreted.** Dates, ports, arrival and departure come from the Itinerary tab. Start, end, venue and title of every event come from the agenda of each Day tab (the line with START, END, VENUE, EVENT/ITEM, NOTES). A time is read as a time cell, or typed as `0800`, `8:00`, `8:00 AM`. Anything else is not a time and is not turned into one.
- **The AI only sorts.** For each day the rows go to `/api/eo`. The AI answers, row by row: for guests or only for the team, what kind of thing it is, the ship's own name for the venue, and now and then a note a guest needs, taken from the file's notes. It cannot add a row, and it cannot change a time or a title: those never come back from it. A team meeting, a sound check or a delivery is left out.
- **Nothing disappears and nothing is corrected unseen.** After the import a list says what to look at: every row that was left out, every row without a start time, a time that could not be read, an end before its start (copied as it stands), a port or a time that differs between the Itinerary tab and a Day tab (the Itinerary tab is followed), a date with two ports, and every note guests will read.
- **It works without the AI.** If the AI is not switched on, is at its daily limit or does not answer, every row with a start time is taken over, nothing is left out, and the list says so.
- The result is the draft of that cruise. Guests see nothing until the team publishes. The first day of the cruise is taken from the Itinerary tab. The start and end time of the cruise stay as they are.
- The AI is the same one that writes city pages (see "City pages with the AI button"), with its own limit of 40 Event Orders a day.

## Official reports

On the KPI page (guest feedback) and on the Insights page (what guests opened) the team makes an official report of the open cruise.
The server builds the PDF from the database at that moment, in the look of the site (`server/report.mjs`).

- Every report gets a number (`TC-2026-0001`), the name of who issued it and when, and goes into the register (table `reports`).
- Two fingerprints (SHA-256) are taken: one of the data the report was made from, printed at the foot of every page, and one of the finished file, kept in the register.
- The file is kept on the shelf exactly as issued, so it can be downloaded again. Before it is handed out it is checked against the register once more.
- **Check a report**: choose a PDF. The browser takes its fingerprint and asks the register. The issued file is genuine. The same file with one character changed is not in the register. The file itself is never sent anywhere.
- The typefaces and the logo are inside `server/report-assets.mjs`, so making a report asks no other server for anything.

## How publishing works

1. The team edits one shared draft per cruise. It saves by itself.
2. Publish opens a review: what changes for guests, and what the checks found.
3. After the second confirmation the program is stored as a new version, with who and when.
4. Guest phones ask for the newest version when the app opens, when it comes back to the front, and every 90 seconds. The answer comes from the shelf beside the database (see "The database sleeps").
5. If a colleague published in the meantime, the review opens again against their version.

## Nothing by one click

Nothing in the workspace is removed or changed by a single click.

- Typing in the editor changes the draft only. Guests see nothing until Publish.
- Publish opens the review first. Only "Yes, publish now" on that sheet makes it live.
- Every button that removes or replaces something asks first: the first click turns the button into a question in red,
  the second click within five seconds does it. Left alone, the button goes back and nothing happened. This covers:
  add a day (its button sits right beside the days), remove an event, remove a day, remove a city page, ask the AI again (it would replace the text), discard the draft,
  empty program, sample program, open a sailing file, add a person, new code, remove access, give access back, reopen a follow up.
- A new access level asks on its own sheet, and says what the person will see with it. The list changes only after Yes.
- Mark as handled opens a note first and saves with Save.

`tests/browser/twice.py` proves each of these, including that one click sends nothing to the server.

## The workspace on a phone

Executives and managers read the reports on their phone. Below 700 px the workspace has its own layout: the three buttons
of the navy strip stay reachable, the tabs fit or scroll, the headline numbers stand two by two, the bars sit under their
names, the tables become one block per line, and Publish sits in a bar at the bottom. `tests/browser/sizes.py` opens every
tab from 320 px to a laptop and fails if anything runs off the screen.

After sign in the screen says "Opening the team workspace" until the workspace is ready. The first request of the day wakes
the database, which can take a second or two, and nobody should look at the guest app and wonder.

A printed report (Print on the KPI page) carries the line "Guest feedback report" with the date and time.

The Share page always gives guests the main address of the live site (the one set as primary in Netlify), also when the
team works on another address of the same site. A preview or a local copy shows its own address.

## The database sleeps

Netlify charges for the database by the hour it is awake: 10 credits an hour, and it stays awake for five minutes after each question.
Guest phones ask for the program every 90 seconds. If each of those questions reached the database it would never sleep,
and a sailing would use well over a thousand credits. The Free plan has 300 a month, and at zero Netlify pauses the site.

So guests never reach the database. What they read and send lies on a shelf beside it (Netlify Blobs, `server/box.mjs`):

| Guest action | Where it goes |
|---|---|
| Reads the program | The list of cruises (`plan`) and the copy of each cruise (`sail/<cruise>`) on the shelf, written at every publish |
| Sends a rating | Waits on the shelf under its own number |
| Usage counts | Wait on the shelf in batches |

The database wakes only when the team works: sign in, workspace, publish, KPI, Insights.

- When the team opens the workspace, KPI or Insights, waiting ratings are moved into the database. Each is stored once, with the minute the guest sent it.
- Usage counts are moved in when the admin opens Insights.
- An open workspace does not ask the database every 45 seconds. It asks a small question (`/api/pulse`): has the team changed something, is a rating waiting, is one of them low? A low rating is loaded at once and raises its alert within 45 seconds. Good ratings wait for the next news, for someone opening KPIs, or 15 minutes at the latest.
- The team sign in asks whether a first account is still needed. Once one exists the answer is noted on the shelf.
- If the shelf cannot be reached, guests get the program from the database, and a phone that could not hand over a rating keeps it and sends it again.
- If a publish cannot replace the guests' copy, the copy is removed so no phone keeps an old program, and every workspace load checks it against the database.
- The live site has its own shelf. Every preview gets a separate one.

`npm test` proves it: a busy hour of guests asks the database nothing ("the database sleeps while only guests are busy"). `tests/browser/quiet.py` proves the same for an open workspace.

## Protection

- The access level is checked on the server for every request. The browser is never trusted.
- `netlify.toml` sends a content security policy: the app loads only its own files and talks only to its own server.
- Two people saving the draft or pressing Publish in the same instant: the database accepts one, the other is told.
- Sign in: 8 wrong tries for one email from one place lock that place for 15 minutes. A stranger guessing from elsewhere cannot lock a colleague out that way.
- Guest comments are plain text everywhere. In the spreadsheet download, a comment that starts like a formula gets a leading apostrophe.
- A change typed just before the tab is closed is still saved.

## Motion

The app moves the way a good phone app does. All of it is in `site/index.html`.

- Two springs, `--spring` (settles, no overshoot) and `--bounce` (a small bounce), are real spring curves. Older browsers get the nearest plain curve.
- Coming onto a page: `entrance()`. Each piece rises a little and settles, one after the other (`arrive()`). Only what is on screen moves, at most 12 pieces, done in about half a second.
- Changing day: the new day arrives from the side it comes from. The photo cross-fades and settles.
- Sheets rise from the bottom on phones and pop in on laptops. Their content follows.
- Everything that can be tapped answers the finger: it gets a little smaller and springs back. Stars and choices pop.
- Nothing is hidden by a style sheet while it waits for its turn, so a piece can never stay invisible.
- Guests who asked their phone for less motion get none of it.

To add a page, list its pieces in `UNITS`. To change the feel, change the two curves.

## A steady screen

The app is built so that nothing blinks or jumps. Keep these rules when you change it.

- Launch: the page appears in one move, once the fonts of its first screen are in. One second at most. The team link gets its own quiet launch screen and never shows the guest app first.
- Redraws go through `morph()` in `site/index.html`. It changes only what is different, so photos are not loaded twice and the cursor stays where it is. Do not set `innerHTML` on a part that `morph()` looks after.
- Parts that code fills after the draw carry `data-keep`. Fields without a `value` in the markup belong to the person typing.
- Photos are fetched and unpacked before they are shown: `pic()`.
- Moving between sections dissolves (`swap()`). Browsers that cannot dissolve switch at once. Each guest section remembers its scroll position.
- The workspace fetches what its first screen needs before it is shown: no "Loading" states.
- The scrollbar space is always reserved, so short and long pages sit in the same place.

## Working on it

```
npm install
npm test               # server tests against a throwaway local database
node server/dev.mjs    # the whole app on http://localhost:8765, setup code LOCAL-SETUP
sh tests/browser/run.sh   # the app used in a real browser: every flow, weak Wi-Fi, screen sizes, accessibility
```

The local server lives on a fixed day in the middle of the December 2026 cruise, so the numbers of that cruise count. Set `TC_TIME` to another moment
(`TC_TIME=2027-03-01T09:00:00+01:00 node server/dev.mjs`) or to `now` for the real time.
The browser checks move its clock with `/__clock?at=<moment>` (only on the local server), so the server and a test phone stand at the same moment.

The browser checks are described in `tests/browser/README.md`. Run them before every release.

Every push to `main` goes live on Netlify. Open a pull request first: Netlify builds a free preview with its own copy of the database.

## Not on the live site yet

- Email or push alerts to the team. Alerts are inside the workspace.
- Photo upload per port. Photos live in `site/img/`.
