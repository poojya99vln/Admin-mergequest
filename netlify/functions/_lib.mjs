// Shared helpers used by the leaderboard, visit-tracking, and admin functions.
import crypto from "node:crypto";

export const STORE_NAME = "merge-quest";

export const json = (data, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...extraHeaders }
  });

export const cleanStr = (s, max = 24) =>
  String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

// ---- lightweight server-side device classification from the User-Agent header ----
export function parseDevice(ua) {
  ua = ua || "";
  let type = "Desktop";
  if (/iPad|Tablet(?!.*Mobile)/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) type = "Tablet";
  else if (/Mobi|iPhone|Android.*Mobile|Windows Phone/i.test(ua)) type = "Mobile";

  let os = "Unknown";
  if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Unknown";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/CriOS/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Version\/.*Safari/i.test(ua) || /Safari\//i.test(ua)) browser = "Safari";

  return { type, os, browser, label: `${type} · ${os} · ${browser}` };
}

// ---- geolocation, supplied automatically by Netlify's edge network (no client permission needed) ----
export function parseGeo(context) {
  const g = context && context.geo;
  if (!g) return { city: null, region: null, country: null, label: "Unknown" };
  const city = g.city || null;
  const region = (g.subdivision && g.subdivision.name) || null;
  const country = (g.country && (g.country.name || g.country.code)) || null;
  const parts = [city, region, country].filter(Boolean);
  return { city, region, country, label: parts.length ? parts.join(", ") : "Unknown" };
}

export function todayKey(ts) {
  return new Date(ts).toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

// ---- simple signed-token auth for the admin dashboard (HMAC, no extra dependencies) ----
function adminSecret() {
  // Falls back to the password itself only if no dedicated secret is configured, so the
  // admin panel still works the moment ADMIN_PASSWORD is set, with room to harden later.
  return process.env.ADMIN_TOKEN_SECRET || process.env.ADMIN_PASSWORD || "merge-quest-dev-secret";
}

export function signAdminToken(ttlMs = 12 * 60 * 60 * 1000) {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + ttlMs })).toString("base64url");
  const sig = crypto.createHmac("sha256", adminSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return false;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", adminSecret()).update(payload).digest("base64url");
  // constant-time-ish comparison
  if (sig.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < sig.length; i++) mismatch |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  if (mismatch !== 0) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof exp === "number" && Date.now() < exp;
  } catch { return false; }
}

export function getBearerToken(req) {
  const h = req.headers.get("authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1] : null;
}

// Read-modify-write a JSON document in Blobs, defaulting to `fallback` if absent/invalid.
export async function readDoc(store, key, fallback) {
  const v = await store.get(key, { type: "json", consistency: "strong" });
  return (v === null || v === undefined) ? fallback : v;
}
