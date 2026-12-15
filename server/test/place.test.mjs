import { test } from "node:test";
import assert from "node:assert/strict";
import { findPlace, setFetch, readLink } from "../place.mjs";
const map = known => setFetch(async u => { u = decodeURIComponent(String(u)); const hit = Object.keys(known).find(k => u.includes("q=" + k.replace(/ /g, "+")) || u.includes("q=" + k)); return Response.json(hit ? [{ lat: known[hit][0], lon: known[hit][1] }] : []); });
test("a pin in a map link is read without asking anybody", () => { assert.equal(readLink("https://www.google.com/maps/place/X/@50.1,8.6,17z/data=!3d50.1085!4d8.6825").at, "50.1085,8.6825"); });
test("words a map does not know: the AI names the place, the map gives the point", async () => {
  map({ "Theodor-Heuss-Brücke, Mainz": ["50.0056", "8.2752"] }); let asked = "";
  const r = await findPlace({ address: "the pier right behind the Hilton by the big bridge", port: "Mainz", ask: async (rules, m) => { asked = m[0].content; return { ops: ["Hilton Pier 7, Mainz", "Theodor-Heuss-Brücke, Mainz"] }; } });
  assert.equal(r.at, "50.0056,8.2752"); assert.equal(r.via, "ai"); assert.equal(r.near, "Theodor-Heuss-Brücke, Mainz"); assert.match(asked, /TOWN: Mainz/);
});
test("words the map knows: the AI is not asked", async () => { map({ "Rheinufer, Mainz": ["50.0", "8.27"] }); let n = 0; const r = await findPlace({ address: "Rheinufer", port: "Mainz", ask: async () => { n++; return { ops: [] }; } }); assert.equal(r.at, "50,8.27"); assert.equal(n, 0); });
test("nothing found, AI off, or AI answers nonsense: no point, never a guess", async () => {
  map({}); assert.equal((await findPlace({ address: "somewhere nice", port: "Mainz" })).at, "");
  assert.equal((await findPlace({ address: "somewhere nice", port: "Mainz", ask: async () => ({ ops: ["50.1,8.6", 7, ""] }) })).at, "");
  assert.equal((await findPlace({ address: "somewhere nice", port: "Mainz", ask: async () => { throw new Error("down"); } })).at, "");
});
