# Merge Quest 🎈 — Netlify (global leaderboard + admin dashboard)

A physics-based balloon-merge arcade game (portrait, touch-first). The game itself is a
single self-contained `index.html` (Matter.js physics + art + audio inlined). A **global
leaderboard**, **visitor tracking**, and a password-protected **admin dashboard** are all
provided by **Netlify Functions** backed by **Netlify Blobs** — no other backend, database,
or third-party service.

This folder is a **complete, ready-to-deploy project** — `node_modules/` is included, so
nothing needs to be installed before you deploy it (see "Deploy" below).

## What's in the box

```
merge-quest/
├── index.html                      # the game (calls /api/leaderboard and /api/visit)
├── admin/
│   └── index.html                  # password-protected admin dashboard (served at /admin)
├── netlify/
│   └── functions/
│       ├── _lib.mjs                # shared helpers (device/geo parsing, signed tokens) —
│       │                           #   the leading underscore tells Netlify this is NOT
│       │                           #   itself a callable function, only a shared module
│       ├── leaderboard.mjs         # GET/POST /api/leaderboard — scores + full submissions log
│       ├── visit.mjs               # POST /api/visit — lightweight visitor ping
│       ├── admin-auth.mjs          # POST /api/admin-auth — password check, issues a signed token
│       └── admin-data.mjs          # GET /api/admin-data — stats + submissions (token-protected)
├── node_modules/@netlify/blobs/     # the one runtime dependency, already installed
├── package.json / package-lock.json
├── netlify.toml                    # functions dir + redirects + cache headers
├── _redirects / _headers           # drag-drop-friendly equivalents of the same rules
├── 404.html / robots.txt
└── README.md
```

## How the data layer works

Everything lives in one Netlify Blobs store (`merge-quest`), as a few JSON documents:

| Blob key       | What it holds                                                              |
|----------------|------------------------------------------------------------------------------|
| `leaderboard`  | Top 100 ranked scores `{name, score, ts}` — what the game's leaderboard screen shows |
| `submissions`  | Every finished game, in detail: name, gender, age, score, timestamp, device, location (capped at the most recent 5000) |
| `visits`       | Lightweight log of app opens (capped similarly)                            |
| `visit_daily`  | Per-day visitor counts, e.g. `{"2026-06-29": 42}` — powers the trend chart and never loses history even after `visits` is trimmed |
| `counters`     | Running totals (total visitors, total games, score sum/max) that stay accurate forever, even after the capped logs above trim old entries |

**Device and location are captured automatically, server-side** — the browser is never asked
for location permission. Device type/OS/browser come from parsing the `User-Agent` header;
city/region/country come from `context.geo`, which Netlify's edge network supplies to every
Function for free based on the request's IP. If geo data isn't available (e.g. local dev),
location shows as "Unknown" instead of failing.

The game client still works with **no backend at all** — if any `/api/*` call fails (e.g. you
just open `index.html` directly with no server), it falls back to a local-only copy in
`localStorage`, so the game is always playable.

## The admin dashboard

Visit **`/admin`** on your deployed site. It shows:
- Total visitors, today's visitors, games played, average score, highest score
- A 30-day daily-visitor trend chart
- The top-10 leaderboard
- A searchable, filterable, sortable table of every submission (name, gender, age, score,
  timestamp, device, location), with **CSV** and **Excel** export of whatever's currently filtered
- Filters: name search, date range, gender, score range

**Authentication:** password-based, not Netlify Identity. Identity requires enabling a separate
Netlify service per-site and ships its own client widget — overkill for a single admin password.
Instead, `/api/admin-auth` checks a password you set against an environment variable and, on
success, issues a signed, expiring token (HMAC-SHA256, 12-hour lifetime, no extra dependencies).
`/api/admin-data` verifies that token on every request before returning any data.

### Turning the admin dashboard on

1. In the Netlify dashboard: **Site settings → Environment variables**.
2. Add `ADMIN_PASSWORD` with whatever password you want to use.
3. *(Optional, recommended)* Also add `ADMIN_TOKEN_SECRET` — any other long random string,
   used to sign login tokens. If you skip this, `ADMIN_PASSWORD` itself is used as the signing
   secret, which works fine but means rotating the password also invalidates existing sessions.
4. Redeploy (env var changes need a new deploy to take effect for Functions).
5. Visit `/admin` and log in.

Until `ADMIN_PASSWORD` is set, `/admin` shows a clear message instead of a confusing failure.

## Deploy (recommended: Git or CLI)

This folder already includes `node_modules/`, so even a plain drag-and-drop deploy will have
the leaderboard and admin API working immediately. Git or CLI deploys are still the better
long-term choice since Netlify will manage the dependency for you on every future deploy.

### Option A — Drag & drop
Go to https://app.netlify.com/drop and drag this folder in. Works immediately; just remember
to set `ADMIN_PASSWORD` (see above) and redeploy once to enable the admin dashboard.

### Option B — Netlify CLI
```bash
npm install -g netlify-cli
netlify login
cd merge-quest
netlify deploy --prod
```

### Option C — Git (continuous deploy)
1. Push this folder to a GitHub/GitLab/Bitbucket repo.
2. Netlify → **Add new site → Import an existing project**, choose the repo.
3. **Build command:** leave empty. **Publish directory:** the folder with `index.html`.
4. Set `ADMIN_PASSWORD` in environment variables, then deploy.

> Netlify Blobs itself needs no setup beyond the dependency — the Function gets its Blobs
> context from the runtime automatically. No API keys for Blobs specifically.

## Local development

```bash
cd merge-quest
netlify dev        # serves the game + admin + all functions, e.g. http://localhost:8888
```
Set `ADMIN_PASSWORD` in a local `.env` file (or `netlify env:set`) to test the admin login locally.

## API reference

| Endpoint              | Method | Auth         | Purpose                                  |
|------------------------|--------|--------------|-------------------------------------------|
| `/api/leaderboard`     | GET    | none         | Top scores                                |
| `/api/leaderboard`     | POST   | none         | Submit a finished game's score            |
| `/api/visit`           | POST   | none         | Record an app-open (visitor) ping         |
| `/api/admin-auth`      | POST   | password     | Exchange the admin password for a token   |
| `/api/admin-data`      | GET    | Bearer token | Aggregated stats + full submissions log   |

## Notes & trade-offs

- Blobs documents are updated with read-modify-write; under very high concurrent writes the
  last writer wins. Plenty for a casual game's traffic; for heavier scale, shard into one blob
  per event and aggregate on read instead.
- The `submissions`/`visits` raw logs are capped at the most recent 5000 entries to bound
  storage size, but the dashboard's lifetime totals (visitors, games played, average/highest
  score) come from the `counters` document, so those numbers stay accurate forever even after
  older raw entries get trimmed.
- Admin auth is intentionally simple (single shared password, signed token) — a good fit for
  one or a few trusted admins. It is not a multi-user/role-based system.
- Fixed 1080×1920 stage for the game itself, scaled to fit; letterboxes cleanly on phones.
  The admin dashboard uses a normal fluid responsive layout instead (it's a data tool, not
  a fixed-canvas game), with the same color palette and fonts for visual consistency.
- The game's `index.html` can also be wrapped with Capacitor/WebView for app stores (point
  its API calls at your deployed Netlify URL).
