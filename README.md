# Transcend Connect Daily Program

Guest daily program for Transcend Connect, plus the team workspace behind it.

## What is in here

| Folder | What it is |
|---|---|
| `site/` | The whole app. Plain files, no build step. |
| `site/index.html` | Guest app: program, itinerary, feedback. Phone first, with its own laptop layout. |
| `site/crew.js`, `site/crew.css` | Team workspace: the guest page opened for editing, KPIs, the assistant. Loaded only after sign in. |
| `site/lib/` | Readers for Excel, Word and PDF files used by the assistant. |
| `db/schema.sql` | Database plan for Netlify Database. Draft, not applied yet. |
| `netlify.toml` | Tells Netlify to publish the `site` folder. |

## Access levels

| | Ship team | Management | Executive |
|---|---|---|---|
| Edit the program and publish to guests | Yes | Yes | No |
| KPIs and guest feedback | Yes | Yes | View only |
| Cruise settings | No | Yes | No |
| Add people and set their level | No | Yes | No |

## Status

- Guest app and team workspace: working prototype.
- Sign in: prototype PINs (2026 ship team, 3030 management, 4040 executive). Personal logins come with Netlify Identity.
- Data: saved in the browser, or in the Claude preview store. Not yet a shared database.
- Assistant: runs inside the Claude preview. The live site needs a small server function and an AI key.

## Going live

Everything runs on GitHub plus Netlify. Nothing else.

1. Connect this repository to Netlify. Publish folder: `site`. Every push then goes live by itself.
2. Turn on Netlify Database and apply `db/schema.sql`.
3. Turn on Netlify Identity. Each person gets a login and one level: ship, management or executive.
4. Add the server functions that sit between the app and the database and check the level on every request.
5. Switch the app from PINs and browser storage to those functions.
6. Add the server function for the assistant.
