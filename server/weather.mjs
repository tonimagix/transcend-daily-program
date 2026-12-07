// The weather for guests: what each day will be like in its port, in plain words.
//
// Where the numbers come from: the open forecast data of Germany's national weather service, Deutscher Wetterdienst (DWD).
// It is read through Bright Sky (brightsky.dev), a free service that hands that data out for a place on the map. No
// account and no key are needed, and it may be used by a company. The data is under the license CC BY 4.0: the source
// must be named, and it must be said when the data was worked on. The app names it under every forecast and explains
// it in the disclaimer (site/legal.js). The forecast reaches about nine days ahead and also covers the ports of the
// Netherlands, France, Switzerland, Austria and Hungary, through the weather station nearest to each port.
//
// What is made of the numbers here, once per day and port:
//   hi, lo   the warmest and the coldest hour between 7 in the morning and 10 at night, in degrees Celsius
//   feel     how the air feels between 9 and 6, when guests are out: wind makes cold air colder, damp heat feels hotter
//   say      the day in two or three words: "Light snow", "Rain at times", "Partly cloudy"
//   tip      what to wear and what to take, from the temperature it feels like and from rain, snow and wind
//   rise, set   sunrise and sunset in ship time, worked out from the calendar and the place (they need no forecast)
// The phone turns Celsius into Fahrenheit and shows both.
//
// Nothing is guessed. A port that is not in the list below, a day too far ahead, a day that is over, or a day the
// weather service has no numbers for simply has no weather in the app. The same when the service cannot be reached:
// the last forecast stays for half a day, then it is taken away.
import { addDays, TZ } from "./cruises.mjs";

export const CREDIT = "Forecast data: Deutscher Wetterdienst";
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Where each port lies: latitude and longitude of the town, to a few hundred metres. A weather forecast is the same
// across a whole town, so this is exact enough. Names are written in small letters without accents, as in site/ports.js.
// To add a port: one line here. A port that is missing has no weather, nothing else changes.
export const PLACES = {
  // Main and Main-Danube Canal
  "frankfurt": [50.1109, 8.6821], "aschaffenburg": [49.9757, 9.1452], "miltenberg": [49.7039, 9.2644], "wertheim": [49.7590, 9.5085],
  "wurzburg": [49.7913, 9.9534], "kitzingen": [49.7372, 10.1597], "schweinfurt": [50.0492, 10.2194], "bamberg": [49.8988, 10.9028],
  "erlangen": [49.5897, 11.0078], "nurnberg": [49.4521, 11.0767],
  // Danube
  "regensburg": [49.0134, 12.1016], "passau": [48.5667, 13.4319], "linz": [48.3069, 14.2858], "melk": [48.2269, 15.3319],
  "krems": [48.4102, 15.6037], "vienna": [48.2082, 16.3738], "bratislava": [48.1486, 17.1077], "budapest": [47.4979, 19.0402],
  // Rhine and Neckar
  "basel": [47.5596, 7.5886], "breisach": [48.0290, 7.5810], "strasbourg": [48.5734, 7.7521], "kehl": [48.5730, 7.8150],
  "speyer": [49.3172, 8.4311], "mannheim": [49.4875, 8.4660], "heidelberg": [49.3988, 8.6724], "mainz": [49.9929, 8.2473],
  "rudesheim": [49.9790, 7.9240], "koblenz": [50.3569, 7.5890], "bonn": [50.7374, 7.0982], "cologne": [50.9375, 6.9603],
  "dusseldorf": [51.2277, 6.7735],
  // Moselle
  "cochem": [50.1469, 7.1667], "bernkastel-kues": [49.9160, 7.0760], "trier": [49.7499, 6.6371],
  // Netherlands and Belgium
  "amsterdam": [52.3676, 4.9041], "rotterdam": [51.9244, 4.4777], "nijmegen": [51.8126, 5.8372], "arnhem": [51.9851, 5.8987],
  "antwerp": [51.2194, 4.4025], "brussels": [50.8503, 4.3517], "ghent": [51.0543, 3.7174],
};
// Other ways the same port is written.
const SAME = { nuremberg: "nurnberg", nuernberg: "nurnberg", wuerzburg: "wurzburg", koln: "cologne", koeln: "cologne", strassburg: "strasbourg",
  "frankfurt-am-main": "frankfurt", wien: "vienna", duesseldorf: "dusseldorf", ruedesheim: "rudesheim", "rudesheim-am-rhein": "rudesheim",
  bernkastel: "bernkastel-kues", antwerpen: "antwerp", gent: "ghent", brussel: "brussels", bruxelles: "brussels", "krems-an-der-donau": "krems" };
const slug = v => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const placeKey = name => { const k = slug(String(name || "").replace(/\s*\([^)]*\)/g, "")); return SAME[k] || k; };       // "Frankfurt (Main)" is Frankfurt
export const placeOf = name => PLACES[placeKey(name)] || null;

/* ---------- sunrise and sunset ---------- */
// The standard formula of the US weather service (NOAA), good to a minute or two at these latitudes.
const rad = d => d * Math.PI / 180, pad = n => String(n).padStart(2, "0");
let clockFmt = null;
const shipHM = ms => { clockFmt = clockFmt || new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", hour: "numeric", minute: "numeric" });
  const p = {}; for (const x of clockFmt.formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = +x.value; return pad(p.hour % 24) + ":" + pad(p.minute); };
export function sun(date, lat, lon) {
  if (!ISO.test(String(date)) || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const [y, m, d] = date.split("-").map(Number), day0 = Date.UTC(y, m - 1, d), n = Math.round((day0 - Date.UTC(y, 0, 1)) / 864e5) + 1;
  const g = 2 * Math.PI / 365 * (n - 1 + 0.5);        // the middle of the day
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(dec)) - Math.tan(rad(lat)) * Math.tan(dec);
  if (c < -1 || c > 1) return null;                    // far north in midsummer or midwinter: the sun does not rise or does not set
  const ha = Math.acos(c) * 180 / Math.PI, at = min => shipHM(day0 + Math.round(min) * 60000);
  return { rise: at(720 - 4 * (lon + ha) - eq), set: at(720 - 4 * (lon - ha) - eq) };
}

/* ---------- how it feels ---------- */
// Cold and wind: the wind chill formula the weather services of Canada and the US use (from 10 °C down, wind above 4.8 km/h).
// Heat and damp air: the heat index of the US weather service (from 27 °C up). In between, the air feels like what the thermometer says.
export function feelsLike(t, wind, dew) {
  if (!Number.isFinite(t)) return null;
  const v = Number.isFinite(wind) ? wind : 0;
  if (t <= 10 && v > 4.8) { const p = Math.pow(v, 0.16); return 13.12 + 0.6215 * t - 11.37 * p + 0.3965 * t * p; }
  if (t >= 27 && Number.isFinite(dew)) {
    const rh = Math.min(100, 100 * Math.exp(17.625 * dew / (243.04 + dew)) / Math.exp(17.625 * t / (243.04 + t))), f = t * 9 / 5 + 32;
    if (rh < 40) return t;
    const hi = -42.379 + 2.04901523 * f + 10.14333127 * rh - 0.22475541 * f * rh - 0.00683783 * f * f - 0.05481717 * rh * rh + 0.00122874 * f * f * rh + 0.00085282 * f * rh * rh - 0.00000199 * f * f * rh * rh;
    return Math.max(t, (hi - 32) * 5 / 9);
  }
  return t;
}

/* ---------- one day in a few words ---------- */
const hourOf = r => +String(r.timestamp).slice(11, 13);
const num = v => (Number.isFinite(v) ? v : 0);
const one = v => Math.round(v * 10) / 10;
// What to wear, by the temperature it feels like.
const WEAR = [
  [-8, "Bitterly cold.", "Wear your warmest coat, a hat, a scarf and gloves."],
  [0, "Very cold.", "Wear a warm coat, a hat, a scarf and gloves."],
  [6, "Cold.", "Wear a warm coat. A hat and gloves are a good idea."],
  [12, "Chilly.", "A warm jacket is a good idea."],
  [18, "Mild.", "A light jacket or a sweater is enough."],
  [25, "Pleasant.", "Light layers are enough."],
  [31, "Warm.", "Wear light clothing and drink plenty of water."],
  [Infinity, "Hot.", "Wear light clothing, a hat and sunscreen, and drink plenty of water."]];
// records: the hours of the weather service for this place. date: the day, as the ship's calendar has it. Returns null
// when the hours do not cover the day well enough to speak about it.
export function summarize(records, date, place, port = "") {
  const day = (Array.isArray(records) ? records : []).filter(r => r && typeof r.timestamp === "string" && r.timestamp.slice(0, 10) === date && Number.isFinite(r.temperature));
  const span = (a, b) => day.filter(r => hourOf(r) >= a && hourOf(r) <= b);
  const wake = span(7, 22), out = span(9, 18), sky = span(8, 20);
  if (wake.length < 10 || out.length < 6 || sky.length < 8) return null;
  const temps = wake.map(r => r.temperature), hi = Math.max(...temps), lo = Math.min(...temps);
  const felt = out.map(r => feelsLike(r.temperature, r.wind_speed, r.dew_point)), feel = felt.reduce((a, b) => a + b, 0) / felt.length;
  // an hour counts as wet when the service names rain, snow or the like for it and also expects some to fall
  const wet = r => ["rain", "snow", "sleet", "hail", "thunderstorm"].includes(r.condition) && (num(r.precipitation) >= 0.1 || num(r.precipitation_probability) >= 30);
  const count = c => sky.filter(r => r.condition === c && wet(r)).length;
  const thunder = count("thunderstorm"), snow = count("snow"), sleet = count("sleet") + count("hail"), rain = count("rain"), wetHours = thunder + snow + sleet + rain;
  const total = sky.reduce((a, r) => a + (wet(r) ? num(r.precipitation) : 0), 0), pop = Math.max(0, ...sky.map(r => num(r.precipitation_probability)));
  const cloud = sky.reduce((a, r) => a + num(r.cloud_cover), 0) / sky.length, fog = sky.filter(r => r.condition === "fog").length;
  const windy = Math.max(0, ...out.map(r => num(r.wind_speed))) >= 30 || Math.max(0, ...out.map(r => num(r.wind_gust_speed))) >= 55;
  const wintry = snow + sleet > 0 && snow + sleet >= rain;
  let say;
  if (thunder) say = thunder >= 3 ? "Thunderstorms" : "Thunderstorms possible";
  else if (wetHours) {
    const kind = wintry ? (snow >= 2 && sleet >= 2 ? "Snow and sleet" : snow >= sleet ? "Snow" : "Sleet") : "Rain";
    say = wetHours * 2 >= sky.length ? (total < 2.5 ? "Light " + kind.toLowerCase() : kind) : kind + " at times";
  } else say = fog >= 4 ? "Fog" : cloud <= 25 ? "Sunny" : cloud <= 60 ? "Partly cloudy" : cloud <= 85 ? "Mostly cloudy" : "Cloudy";
  const band = WEAR.find(w => feel <= w[0]), tip = [band[1], band[2]];
  if (thunder || (wetHours && !wintry)) tip.push("Take an umbrella.");
  else if (!wetHours && pop >= 40 && feel > 2) tip.push("A shower is possible, so an umbrella is a good idea.");
  if (wintry || (wetHours && lo <= 0)) tip.push("Paths can be slippery, so wear shoes with a good grip.");
  if (windy) tip.push("It is windy.");
  const s = place ? sun(date, place[0], place[1]) : null;
  return { p: String(port || ""), hi: one(hi), lo: one(lo), feel: one(feel), say, tip: tip.join(" "), ...(s ? { rise: s.rise, set: s.set } : {}) };
}

/* ---------- asking the weather service, and keeping the answer ---------- */
const SOURCE = "https://api.brightsky.dev/weather";
const AHEAD = 9;                         // days ahead the forecast is asked for
const FRESH = 3 * 3600e3;                // a forecast is asked again after three hours (the weather service renews it every six)
const RETRY = 10 * 60e3;                 // after a failed try, the next one waits ten minutes
const KEEP = 12 * 3600e3;                // when the service cannot be reached, the last forecast stays this long
const WAIT = 7000;                       // how long one question may take
let provider = null;                     // tests and the local copy put a stand-in here: (lat, lon, date) => what Bright Sky answers
export const setProvider = f => { provider = f; };
async function ask(lat, lon, date) {
  if (provider) return provider(lat, lon, date);
  const r = await fetch(`${SOURCE}?lat=${lat}&lon=${lon}&date=${date}&last_date=${addDays(date, 1)}&tz=${encodeURIComponent(TZ)}`,
    { headers: { accept: "application/json", "user-agent": "TranscendConnectDailyProgram/1.0" }, signal: AbortSignal.timeout(WAIT) });
  if (!r.ok) throw new Error("weather service answered " + r.status);
  return r.json();
}
// The weather of one cruise, from today on: { at, days: { "2026-12-08": { p, hi, lo, feel, say, tip, rise, set } } }.
// bx is the shelf (server/box.mjs), p the program, now the server's clock in milliseconds, today the ship's date.
export async function weatherOf(bx, sid, p, now, today) {
  const want = [];
  if (p && ISO.test(String(p.start || "")) && Array.isArray(p.days)) p.days.forEach((d, i) => {
    const date = addDays(p.start, i), place = placeOf(d && d.port);
    if (place && date >= today && date <= addDays(today, AHEAD)) want.push({ date, port: String(d.port), place });
  });
  if (!want.length) return { at: 0, days: {} };
  const key = "wx/" + sid;
  let kept = null; try { kept = await bx.get(key, { type: "json" }); } catch (e) { console.error("shelf read", e && e.message); }
  const old = (kept && kept.days) || {}, none = (kept && Array.isArray(kept.none) && kept.none) || [], at = (kept && +kept.at) || 0, tried = (kept && +kept.tried) || 0, bad = !!(kept && kept.bad);
  const have = w => !!old[w.date] && old[w.date].p === w.port, tag = w => w.date + "|" + w.port;
  const pick = () => { const days = {}; for (const w of want) if (have(w) && now - at < KEEP + FRESH) days[w.date] = old[w.date]; return days; };
  const complete = want.every(w => have(w) || none.includes(tag(w)));
  // fresh and nothing missing: the kept forecast is the answer. The same for ten minutes after a try the service did not answer.
  if ((now >= at && now - at < FRESH && complete) || (bad && now >= tried && now - tried < RETRY)) return { at, days: pick() };
  const got = await Promise.all(want.map(w => ask(w.place[0], w.place[1], w.date).then(j => summarize(j && j.weather, w.date, w.place, w.port), e => { console.error("weather", w.port, w.date, e && e.message); return undefined; })));
  const days = {}, gone = []; let ok = false;
  want.forEach((w, i) => {
    if (got[i]) { days[w.date] = got[i]; ok = true; }
    else if (got[i] === null) { gone.push(tag(w)); ok = true; }                       // the service answered, but has too little for this day
    else if (have(w) && now - at < KEEP) days[w.date] = old[w.date];                  // not reached: the last forecast stays for now
  });
  const next = { at: ok ? now : at, tried: now, bad: got.some(x => x === undefined), days, none: gone };
  try { await bx.setJSON(key, next); } catch (e) { console.error("shelf write", e && e.message); }
  return { at: next.at, days };
}
