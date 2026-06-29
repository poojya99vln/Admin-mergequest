// Admin dashboard data — Netlify Function (auth-protected).
//   GET /api/admin-data  (Authorization: Bearer <token> from /api/admin-auth)
// Returns aggregated stats, the daily-visitor trend, the leaderboard, and the full
// submissions log that powers the admin dashboard's searchable/filterable table.
import { getStore } from "@netlify/blobs";
import { STORE_NAME, json, todayKey, readDoc, verifyAdminToken, getBearerToken } from "./_lib.mjs";

const TREND_DAYS = 30;

export default async (req) => {
  if (req.method !== "GET") return json({ error: "method not allowed" }, 405);

  const token = getBearerToken(req);
  if (!verifyAdminToken(token)) {
    return json({ error: "Unauthorized" }, 401);
  }

  const store = getStore(STORE_NAME);
  const [leaderboard, submissions, counters, daily] = await Promise.all([
    readDoc(store, "leaderboard", []),
    readDoc(store, "submissions", []),
    readDoc(store, "counters", { totalVisits: 0, totalSubmissions: 0, scoreSum: 0, scoreMax: 0 }),
    readDoc(store, "visit_daily", {})
  ]);

  const subs = Array.isArray(submissions) ? submissions : [];
  const totalSubmissions = counters.totalSubmissions || subs.length;
  const scoreSum = counters.scoreSum ?? subs.reduce((s, r) => s + (r.score || 0), 0);
  const averageScore = totalSubmissions > 0 ? Math.round(scoreSum / totalSubmissions) : 0;
  const highestScore = counters.scoreMax ?? subs.reduce((m, r) => Math.max(m, r.score || 0), 0);

  const today = todayKey(Date.now());
  const todayVisitors = (daily && daily[today]) || 0;

  // last TREND_DAYS days, oldest -> newest, zero-filled so the chart has no gaps
  const trend = [];
  for (let i = TREND_DAYS - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    trend.push({ date: key, visitors: (daily && daily[key]) || 0 });
  }

  return json({
    totals: {
      totalVisitors: counters.totalVisits || 0,
      todayVisitors,
      totalSubmissions,
      averageScore,
      highestScore
    },
    dailyTrend: trend,
    leaderboard: Array.isArray(leaderboard) ? leaderboard.slice(0, 100) : [],
    submissions: subs
  });
};
