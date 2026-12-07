// The weather: the sums, the words, the keeping, and the address guests' phones ask. No database is needed for any of it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.TC_TIME = "2026-12-08T09:00:00+01:00";      // the server stands in the middle of the cruise that comes with the app
const here = path.dirname(fileURLToPath(import.meta.url));
const W = await import("../weather.mjs");
const { memoryBox } = await import("../box.mjs");
const cruises = await import("../cruises.mjs");
const api = (await import("../../netlify/functions/api.mjs")).default;
const real = JSON.parse(readFileSync(path.join(here, "wx-wurzburg-2026-12-08.json"), "utf8"));       // a real answer of the weather service
const F = c => Math.round(c * 9 / 5 + 32);

// A stand-in for the weather service that answers like it: 24 hours of one kind of weather. It counts how often it is asked.
const hours = (date, o = {}) => ({ weather: Array.from({ length: 24 }, (_, h) => ({ timestamp: `${date}T${String(h).padStart(2, "0")}:00:00+01:00`, temperature: (o.t ?? 5) + (h >= 12 && h <= 15 ? 2 : 0),
  wind_speed: o.wind ?? 6, wind_gust_speed: o.gust ?? 12, cloud_cover: o.cloud ?? 50, condition: typeof o.cond === "function" ? o.cond(h) : o.cond ?? "dry", precipitation: o.rain ?? 0, precipitation_probability: o.pop ?? 0, dew_point: o.dew ?? 0 })) });
let asked = [], mode = "on";
W.setProvider(async (lat, lon, date) => { asked.push([lat, lon, date]); if (mode === "down") throw new Error("down"); if (mode === "none") return { weather: [] }; return hours(date, { t: 3 }); });
const shelf = () => { const b = memoryBox(); b._m.clear(); b.fail = null; return b; };
const prog = (ports, start = "2026-12-08") => ({ sid: "t", start, days: ports.map(p => ({ port: p, events: [] })) });
const T0 = Date.parse("2026-12-08T09:00:00+01:00"), H = 3600e3;

test("sunrise and sunset match the printed daily program and known days", () => {
  assert.deepEqual(W.sun("2026-12-06", 49.9757, 9.1452), { rise: "08:06", set: "16:23" });        // the ship's printed program for Aschaffenburg said 08:06 and 16:22
  assert.deepEqual(W.sun("2026-06-21", 52.3676, 4.9041), { rise: "05:18", set: "22:06" });        // Amsterdam on the longest day, in summer time
  const b = W.sun("2026-03-29", 47.4979, 19.0402); assert.ok(b.rise > "06:20" && b.rise < "06:40" && b.set > "19:00" && b.set < "19:15", JSON.stringify(b));     // the day the clocks go forward
  assert.equal(W.sun("2026-06-21", 78, 15), null);          // far north in June the sun does not set: no times are made up
  assert.equal(W.sun("not a day", 50, 8), null);
});

test("how it feels: wind makes cold colder, damp heat hotter, and in between it is the thermometer", () => {
  assert.ok(Math.abs(W.feelsLike(-10, 30) - -19.5) < 0.3);              // the chart of the weather services says -20
  assert.ok(Math.abs(W.feelsLike(-1.5, 9.3) - -4.9) < 0.1);
  assert.equal(W.feelsLike(5, 3), 5);                                    // hardly any wind: no wind chill
  assert.equal(W.feelsLike(18, 40, 10), 18);                             // mild air: wind does not count
  assert.ok(Math.abs(W.feelsLike(32, 5, 26) - 40.7) < 0.6);              // 32 degrees and damp: about 41
  assert.equal(W.feelsLike(32, 5, 5), 32);                               // 32 degrees and dry: 32
  assert.equal(W.feelsLike(NaN, 5), null);
});

test("ports are found whatever way they are written, and an unknown port has no place", () => {
  for (const n of ["Würzburg", "Wuerzburg", "WÜRZBURG "]) assert.deepEqual(W.placeOf(n), [49.7913, 9.9534]);
  assert.deepEqual(W.placeOf("Frankfurt (Main)"), W.placeOf("Frankfurt"));
  assert.deepEqual(W.placeOf("Nuremberg"), W.placeOf("Nürnberg"));
  assert.deepEqual(W.placeOf("Köln"), W.placeOf("Cologne"));
  for (const n of ["Scenic sailing", "", null, "At sea"]) assert.equal(W.placeOf(n), null);
  // every place lies in the part of Europe the rivers run through
  for (const [k, [lat, lon]] of Object.entries(W.PLACES)) assert.ok(lat > 45 && lat < 54 && lon > 2 && lon < 20, k);
});

test("a real answer of the weather service becomes one clear day", () => {
  const s = W.summarize(real.weather, "2026-12-08", W.placeOf("Würzburg"), "Würzburg");
  assert.deepEqual(s, { p: "Würzburg", hi: 0.2, lo: -3.3, feel: -5.1, say: "Light snow and sleet",
    tip: "Very cold. Wear a warm coat, a hat, a scarf and gloves. Paths can be slippery, so wear shoes with a good grip.", rise: "08:05", set: "16:20" });
  assert.deepEqual([F(s.hi), F(s.lo), F(s.feel)], [32, 26, 23]);       // what the phone shows in Fahrenheit
  // the warmest hour of that day was 11 at night: the high is taken from the hours guests are up
  assert.equal(Math.max(...real.weather.filter(r => r.timestamp.startsWith("2026-12-08")).map(r => r.temperature)), 0.3);
  // one hour of the next day is not a day
  assert.equal(W.summarize(real.weather, "2026-12-09", W.placeOf("Würzburg"), "Würzburg"), null);
  assert.equal(W.summarize([], "2026-12-08", null), null);
  assert.equal(W.summarize(null, "2026-12-08", null), null);
  // hours without a temperature are not counted, and too few of them is no day
  assert.equal(W.summarize(real.weather.map((r, i) => (i % 2 ? { ...r, temperature: null } : r)), "2026-12-08", null), null);
});

test("the words for the day and what to wear", () => {
  const day = o => W.summarize(hours("2026-07-01", o).weather, "2026-07-01", [50, 8], "X");
  const say = o => day(o).say, tip = o => day(o).tip;
  assert.equal(say({ cloud: 10 }), "Sunny"); assert.equal(say({ cloud: 40 }), "Partly cloudy"); assert.equal(say({ cloud: 70 }), "Mostly cloudy"); assert.equal(say({ cloud: 100 }), "Cloudy");
  assert.equal(say({ cond: "fog", cloud: 100 }), "Fog");
  assert.equal(say({ cond: "rain", rain: 0.5, pop: 80 }), "Rain"); assert.equal(say({ cond: "rain", rain: 0.1, pop: 60 }), "Light rain");
  assert.equal(say({ cond: h => (h === 14 || h === 15 ? "rain" : "dry"), rain: 0.5, pop: 60 }), "Rain at times");
  assert.equal(say({ cond: "snow", rain: 0.5, pop: 80, t: -3 }), "Snow"); assert.equal(say({ cond: "sleet", rain: 0.1, pop: 50, t: 0 }), "Light sleet");
  assert.equal(say({ cond: h => (h % 2 ? "snow" : "sleet"), rain: 0.5, pop: 70, t: -1 }), "Snow and sleet");
  assert.equal(say({ cond: h => (h === 16 ? "thunderstorm" : "dry"), rain: 3, pop: 70, t: 24 }), "Thunderstorms possible");
  assert.equal(say({ cond: "thunderstorm", rain: 3, pop: 90, t: 24 }), "Thunderstorms");
  // the service names rain for an hour but expects none to fall: the day is not called rainy
  assert.equal(say({ cond: "rain", rain: 0, pop: 10, cloud: 90 }), "Cloudy");
  assert.equal(tip({ t: -14, wind: 20 }), "Bitterly cold. Wear your warmest coat, a hat, a scarf and gloves.");
  assert.equal(tip({ t: -3 }), "Very cold. Wear a warm coat, a hat, a scarf and gloves.");
  assert.equal(tip({ t: 3 }), "Cold. Wear a warm coat. A hat and gloves are a good idea.");
  assert.equal(tip({ t: 9, wind: 0 }), "Chilly. A warm jacket is a good idea.");
  assert.equal(tip({ t: 15 }), "Mild. A light jacket or a sweater is enough.");
  assert.equal(tip({ t: 21 }), "Pleasant. Light layers are enough.");
  assert.equal(tip({ t: 27, dew: 10 }), "Warm. Wear light clothing and drink plenty of water.");
  assert.equal(tip({ t: 33, dew: 10 }), "Hot. Wear light clothing, a hat and sunscreen, and drink plenty of water.");
  assert.equal(tip({ t: 10, cond: "rain", rain: 0.5, pop: 80 }), "Chilly. A warm jacket is a good idea. Take an umbrella.");
  assert.equal(tip({ t: 10, pop: 50 }), "Chilly. A warm jacket is a good idea. A shower is possible, so an umbrella is a good idea.");
  assert.equal(tip({ t: -2, cond: "snow", rain: 0.5, pop: 80 }), "Very cold. Wear a warm coat, a hat, a scarf and gloves. Paths can be slippery, so wear shoes with a good grip.");
  assert.equal(tip({ t: 14, wind: 35 }), "Mild. A light jacket or a sweater is enough. It is windy.");
  // no line has a dash, and every line ends with a full stop
  for (const o of [{ t: -14 }, { t: 3, cond: "rain", rain: 1, pop: 90 }, { t: 30, dew: 25 }]) assert.match(tip(o), /^[^–—]+\.$/);
});

test("the forecast is asked once and then kept: three hours fresh, half a day when the service is away", async () => {
  const bx = shelf(), p = prog(["Würzburg", "Kitzingen", "Scenic sailing", "Bamberg"]); asked = []; mode = "on";
  const a = await W.weatherOf(bx, "t", p, T0, "2026-12-08");
  assert.deepEqual(Object.keys(a.days), ["2026-12-08", "2026-12-09", "2026-12-11"]);       // the day without a port has no weather
  assert.equal(a.at, T0); assert.equal(asked.length, 3); assert.equal(a.days["2026-12-09"].p, "Kitzingen");
  await W.weatherOf(bx, "t", p, T0 + 2 * H, "2026-12-08"); assert.equal(asked.length, 3, "within three hours the kept forecast is used");
  const b = await W.weatherOf(bx, "t", p, T0 + 3 * H + 1, "2026-12-08"); assert.equal(asked.length, 6, "after three hours it is asked again"); assert.equal(b.at, T0 + 3 * H + 1);
  // the service goes away: the last forecast stays, and it is not asked again for ten minutes
  mode = "down"; const t1 = T0 + 7 * H;
  const c = await W.weatherOf(bx, "t", p, t1, "2026-12-08"); assert.equal(asked.length, 9); assert.equal(Object.keys(c.days).length, 3); assert.equal(c.at, T0 + 3 * H + 1, "the answer still carries the time of the last real forecast");
  await W.weatherOf(bx, "t", p, t1 + 5 * 60e3, "2026-12-08"); assert.equal(asked.length, 9, "five minutes later it is not asked again");
  await W.weatherOf(bx, "t", p, t1 + 11 * 60e3, "2026-12-08"); assert.equal(asked.length, 12, "after ten minutes it is");
  // still away half a day after the last forecast: old weather is taken away, never shown as if it were new
  const d = await W.weatherOf(bx, "t", p, T0 + 3 * H + 12 * H + 60e3, "2026-12-08"); assert.deepEqual(d.days, {});
  // it comes back
  mode = "on"; const e = await W.weatherOf(bx, "t", p, T0 + 17 * H, "2026-12-09"); assert.deepEqual(Object.keys(e.days), ["2026-12-09", "2026-12-11"], "a day that is over is no longer asked for");
});

test("only what is needed is asked: from today on, nine days ahead, known ports, and again when a port changes", async () => {
  const bx = shelf(); asked = []; mode = "on";
  const long = prog(Array(14).fill("Bamberg"), "2026-12-05");
  const a = await W.weatherOf(bx, "t", long, T0, "2026-12-08");
  assert.deepEqual(Object.keys(a.days), ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]);
  assert.ok(asked.every(x => x[0] === 49.8988 && x[1] === 10.9028));
  // the team moves a day to another port: the kept forecast of the old port is not shown for it
  asked = []; const moved = { ...long, days: long.days.map((d, i) => (i === 4 ? { port: "Nürnberg", events: [] } : d)) };
  const b = await W.weatherOf(bx, "t", moved, T0 + 60e3, "2026-12-08"); assert.equal(b.days["2026-12-09"].p, "Nürnberg"); assert.equal(asked.length, 10);
  // a cruise without dates, without days or without a known port asks nothing
  asked = []; for (const p of [{ days: [{ port: "Bamberg" }] }, { start: "2026-12-08", days: [] }, prog(["Somewhere else"]), null]) assert.deepEqual(await W.weatherOf(shelf(), "x", p, T0, "2026-12-08"), { at: 0, days: {} });
  assert.equal(asked.length, 0);
  // the service has nothing for a day (too far ahead for this station): that is remembered, not asked on every visit
  const bx2 = shelf(); mode = "none"; asked = [];
  assert.deepEqual((await W.weatherOf(bx2, "t", prog(["Bamberg"]), T0, "2026-12-08")).days, {}); assert.equal(asked.length, 1);
  await W.weatherOf(bx2, "t", prog(["Bamberg"]), T0 + H, "2026-12-08"); assert.equal(asked.length, 1);
  mode = "on";
});

test("a shelf that cannot be reached does not break the weather", async () => {
  const bx = shelf(); bx.fail = () => true; asked = []; mode = "on";
  const a = await W.weatherOf(bx, "t", prog(["Bamberg"]), T0, "2026-12-08");
  assert.equal(Object.keys(a.days).length, 1); bx.fail = null;
});

test("the address guests' phones ask: the running cruise only, kept at the edge, and a switch to turn it off", async () => {
  const bx = shelf(); await bx.setJSON("plan", { list: [] }); asked = []; mode = "on";       // nothing published: the cruise that comes with the app is running
  const get = async () => { const r = await api(new Request("https://app.test/api/weather"), { ip: "10.0.0.9" }); return { status: r.status, body: await r.json(), headers: r.headers }; };
  const a = await get();
  assert.equal(a.status, 200); assert.equal(a.body.sid, "2026-12-05-magic"); assert.equal(a.body.credit, "Forecast data: Deutscher Wetterdienst");
  assert.deepEqual(Object.keys(a.body.days), ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
  assert.deepEqual(Object.values(a.body.days).map(d => d.p), ["Würzburg", "Kitzingen", "Bamberg", "Erlangen", "Nürnberg"]);
  assert.match(a.headers.get("netlify-cdn-cache-control"), /max-age=300/);
  for (const d of Object.values(a.body.days)) assert.deepEqual(Object.keys(d).sort(), ["feel", "hi", "lo", "p", "rise", "say", "set", "tip"]);
  const n = asked.length; await get(); assert.equal(asked.length, n, "a second phone does not make the server ask the weather service again");
  // no cruise is running (the day after the cruise): nothing is told, and nothing is asked
  cruises.setClock("2026-12-13T09:00:00+01:00"); asked = [];
  const b = await get(); assert.deepEqual(b.body, { sid: "", at: 0, days: {} }); assert.equal(asked.length, 0);
  cruises.setClock("2026-12-08T09:00:00+01:00");
  // the switch
  process.env.TC_WEATHER = "off"; assert.deepEqual((await get()).body, { sid: "", at: 0, days: {} }); delete process.env.TC_WEATHER;
  // only reading is allowed here
  assert.equal((await api(new Request("https://app.test/api/weather", { method: "POST", headers: { "x-tc": "1" } }), { ip: "10.0.0.9" })).status >= 400, true);
});
