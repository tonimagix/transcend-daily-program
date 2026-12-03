# Transcend Connect Daily Program

Guest daily program for Transcend Connect, plus the team workspace behind it.

## What is in here

| Folder | What it is |
|---|---|
| `site/` | The whole app. Plain files, no build step. |
| `site/index.html` | Guest app: program, itinerary, feedback. Phone first, with its own laptop layout. |
| `site/program.js` | The sailing guests see: ports, times, every event. One file per sailing. |
| `sailings/` | Every sailing file kept by date. Not published. |
| `site/crew.js`, `site/crew.css` | Team workspace: the guest page opened for editing, KPIs, the assistant. Loaded only after sign in. |
| `site/lib/` | Readers for Excel, Word and PDF files used by the assistant. |
| `db/schema.sql` | Database plan for Netlify Database. Draft, not applied yet. |
| `netlify.toml` | Tells Netlify to publish the `site` folder. |

## Changing the sailing

1. Build the new sailing in the team workspace, or from the Event Order.
2. In the workspace open Sailing, then Save this sailing as a file. You get `program.js`.
3. Put that file in `site/` and keep a dated copy in `sailings/`.
4. Push. Netlify puts it live in about a minute.

Once the database is on, step 2 to 4 become the Publish button.

## Access levels

| | Ship team | Management | Executive |
|---|---|---|---|
| Edit the program and publish to guests | Yes | Yes | No |
| KPIs and guest feedback | Yes | Yes | View only |
| Cruise settings | No | Yes | No |
| Add people and set their level | No | Yes | No |

## Status

- Guest app and team workspace: working prototype. Built for sailings of any length; the sample is 8 days and it is tested at 10.
- Sign in: prototype PINs, one per access level. Personal logins come with Netlify Identity.
- Data: the sailing comes from `site/program.js`. Edits in the workspace are saved in that browser, or in the Claude preview store. Not yet a shared database.
- Guest feedback on the live site goes to Netlify Forms (form name `feedback`).
- Hosting: this repository is linked to Netlify. Every push to `main` goes live.
- Assistant: runs inside the Claude preview. The live site needs a small server function and an AI key.

## Going live

Everything runs on GitHub plus Netlify. Nothing else.

1. Done: this repository is linked to Netlify. `netlify.toml` sets the publish folder to `site`.
2. Turn on Netlify Database and apply `db/schema.sql`.
3. Turn on Netlify Identity. Each person gets a login and one level: ship, management or executive.
4. Add the server functions that sit between the app and the database and check the level on every request.
5. Switch the app from PINs and browser storage to those functions.
6. Add the server function for the assistant.
