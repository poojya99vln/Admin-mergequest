// Lightweight visitor-tracking ping — Netlify Function + Netlify Blobs.
//   POST /api/visit  -> records that someone opened the app (no body needed)
//
// This is intentionally separate from /api/leaderboard: a "visitor" is anyone who opens
// the app, whether or not they finish (or even start) a game. Called once at app boot.
import { getStore } from "@netlify/blobs";
import { STORE_NAME, json, parseDevice, parseGeo, todayKey, readDoc } from "./_lib.mjs";

const KEY_COUNTERS = "counters";
const KEY_DAILY     = "visit_daily";
const KEY_VISITS    = "visits";
const VISITS_MAX    = 5000; // capped raw log (oldest trimmed); daily counts below never lose history

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const store = getStore(STORE_NAME);
  const ts = Date.now();
  const device = parseDevice(req.headers.get("user-agent"));
  const geo = parseGeo(context);
  const day = todayKey(ts);

  const [counters, daily, visits] = await Promise.all([
    readDoc(store, KEY_COUNTERS, { totalVisits: 0, totalSubmissions: 0 }),
    readDoc(store, KEY_DAILY, {}),
    readDoc(store, KEY_VISITS, [])
  ]);

  counters.totalVisits = (counters.totalVisits || 0) + 1;
  daily[day] = (daily[day] || 0) + 1;

  let v = Array.isArray(visits) ? visits : [];
  v.push({ ts, deviceType: device.type, os: device.os, browser: device.browser, location: geo.label });
  if (v.length > VISITS_MAX) v = v.slice(v.length - VISITS_MAX);

  await Promise.all([
    store.setJSON(KEY_COUNTERS, counters),
    store.setJSON(KEY_DAILY, daily),
    store.setJSON(KEY_VISITS, v)
  ]);

  return json({ ok: true });
};
