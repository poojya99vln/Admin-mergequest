// Admin login — Netlify Function.
//   POST /api/admin-auth {password} -> {token, expires}  (on success)
//                                    -> 401                (on wrong/missing password)
//
// Password-based auth, not Netlify Identity: Identity requires enabling a separate Netlify
// service per-site and ships a client widget; a single shared admin password checked against
// an environment variable is simpler to set up, has no extra moving parts, and is a good fit
// for a one-or-few-admins dashboard like this one. Set ADMIN_PASSWORD in your Netlify site's
// environment variables (Site settings -> Environment variables) to enable the admin panel.
import { json, signAdminToken } from "./_lib.mjs";

const TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const configured = process.env.ADMIN_PASSWORD;
  if (!configured) {
    return json({ error: "Admin panel is not configured yet. Set ADMIN_PASSWORD in your Netlify site's environment variables, then redeploy." }, 503);
  }

  let body;
  try { body = await req.json(); } catch { return json({ error: "invalid json" }, 400); }

  const given = String(body?.password ?? "");
  if (given.length === 0 || given !== configured) {
    // small fixed delay to blunt naive brute-forcing, without adding real infra
    await new Promise(r => setTimeout(r, 350));
    return json({ error: "Incorrect password" }, 401);
  }

  const token = signAdminToken(TTL_MS);
  return json({ token, expires: Date.now() + TTL_MS });
};
