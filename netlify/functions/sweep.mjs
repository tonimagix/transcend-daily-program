// Once a day, by itself: the names of guests are deleted 30 days after their cruise (server/guests.mjs). The database is not needed for it.
import { box } from "../../server/box.mjs";
import { sweep } from "../../server/guests.mjs";
export default async (req, context) => { const bx = box(context), n = await sweep(bx, await bx.get("plan", { type: "json" })); console.log("manifests deleted:", n); };
export const config = { schedule: "@daily" };
