# Transcend Connect Daily Program

Guest daily program for Transcend Connect, plus the team workspace behind it.

## What is in here

| Folder | What it is |
|---|---|
| `site/` | The whole app. Plain files, no build step. |
| `site/index.html` | Guest app: program, itinerary, feedback. Phone first, with its own laptop layout. |
| `site/crew.js`, `site/crew.css` | Team workspace. Loaded only after sign in. |
| `site/lib/` | Readers for Excel, Word and PDF files used by the assistant. |
| `supabase/schema.sql` | Database plan with the three access levels. Draft, not applied yet. |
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
- Sign in: prototype PINs (2026 ship team, 3030 management, 4040 executive). Personal logins come with the database.
- Data: saved in the browser, or in the Claude preview store. Not yet a shared database.
- Assistant: runs inside the Claude preview. The live site needs a small server function and an AI key.

## Going live

1. Connect this repository to Netlify. Publish folder: `site`. Every push then goes live by itself.
2. Create the Supabase project and apply `supabase/schema.sql`.
3. Switch the app from PINs to Supabase logins and from browser storage to the database.
4. Add the server function for the assistant.
