// Global leaderboard + submissions API — Netlify Function + Netlify Blobs.
//   GET  /api/leaderboard?limit=100      -> top scores (JSON array of {name, score, ts})
//   POST /api/leaderboard {name,score,gender,age} -> records a finished game, returns the updated top list
//
// Every POST also appends a detailed record (device + approximate location, both derived
// server-side — no client permission needed) to a separate "submissions" log that powers
// the admin dashboard, and bumps the running counters used for visitor/score stats.
import { getStore } from "@netlify/blobs";
import { STORE_NAME, json, cleanStr, parseDevice, parseGeo, todayKey, readDoc } from "./_lib.mjs";

const KEY_LEADERBOARD = "leaderboard";
const KEY_SUBMISSIONS = "submissions";
const KEY_COUNTERS    = "counters";
const KEY_DAILY        = "visit_daily";
const LB_MAX  = 100;   // leaderboard keeps only the top N
const SUB_MAX = 5000;  // submissions log is capped (oldest trimmed) to bound storage size

// Shown until real scores arrive, so a fresh deploy isn't empty.
const SEED = [
  { name: "Luna", score: 3880 }, { name: "Kai",  score: 3450 },
  { name: "Mira", score: 3120 }, { name: "Otto", score: 2670 },
  { name: "Sky",  score: 2310 }, { name: "Remy", score: 1980 },
  { name: "Juno", score: 1640 }, { name: "Pax",  score: 1290 }
];

export default async (req, context) => {
  const store = getStore(STORE_NAME);

  if (req.method === "GET") {
    let list = await readDoc(store, KEY_LEADERBOARD, null);
    if (!Array.isArray(list)) list = SEED.slice();
    const url = new URL(req.url);
    const limit = Math.min(LB_MAX, Math.max(1, parseInt(url.searchParams.get("limit") || "100", 10) || 100));
    return json(list.slice(0, limit));
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }

    const name = cleanStr(body?.name, 24) || "Player";
    const score = Math.floor(Number(body?.score));
    if (!Number.isFinite(score) || score < 0 || score > 100000) {
      return json({ error: "invalid score" }, 400);
    }
    const genderRaw = cleanStr(body?.gender, 12).toLowerCase();
    const gender = ["male", "female", "other"].includes(genderRaw) ? genderRaw : "unspecified";
    const ageNum = Math.floor(Number(body?.age));
    const age = (Number.isFinite(ageNum) && ageNum > 0 && ageNum <= 120) ? ageNum : null;

    const ts = Date.now();
    const device = parseDevice(req.headers.get("user-agent"));
    const geo = parseGeo(context);

    // 1) ranked leaderboard (top N only, unchanged shape so the game client keeps working)
    let lb = await readDoc(store, KEY_LEADERBOARD, null);
    if (!Array.isArray(lb)) lb = SEED.slice();
    lb.push({ name, score, ts });
    lb.sort((a, b) => b.score - a.score);
    lb = lb.slice(0, LB_MAX);

    // 2) full submissions log (every game, with the extra fields the admin dashboard needs)
    let subs = await readDoc(store, KEY_SUBMISSIONS, []);
    if (!Array.isArray(subs)) subs = [];
    subs.push({
      id: `${ts}-${Math.random().toString(36).slice(2, 8)}`,
      name, gender, age, score, ts,
      device: device.label, deviceType: device.type, os: device.os, browser: device.browser,
      location: geo.label, city: geo.city, region: geo.region, country: geo.country
    });
    if (subs.length > SUB_MAX) subs = subs.slice(subs.length - SUB_MAX);

    // 3) running counters (kept even after the raw log above gets trimmed)
    let counters = await readDoc(store, KEY_COUNTERS, { totalVisits: 0, totalSubmissions: 0, scoreSum: 0, scoreMax: 0 });
    counters.totalSubmissions = (counters.totalSubmissions || 0) + 1;
    counters.scoreSum = (counters.scoreSum || 0) + score;
    counters.scoreMax = Math.max(counters.scoreMax || 0, score);

    await Promise.all([
      store.setJSON(KEY_LEADERBOARD, lb),
      store.setJSON(KEY_SUBMISSIONS, subs),
      store.setJSON(KEY_COUNTERS, counters)
    ]);

    return json(lb);
  }

  return json({ error: "method not allowed" }, 405);
};
