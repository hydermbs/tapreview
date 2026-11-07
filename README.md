# TapReview Dhoraji

NFC/QR counter stands that send happy customers to Google reviews and unhappy ones privately to the owner's WhatsApp. The full build and launch plan is in [docs/plan.md](docs/plan.md), and the UI mocks are in [ui/](ui).

## Layout

| Folder | What it is | Deployed to |
|---|---|---|
| [`apps/api`](apps/api) | Express JSON API: stands, events, agent sign-in, admin, QR/PDF | **Render** (Singapore) |
| [`apps/web`](apps/web) | React + Vite app: customer rating pages and the agent portal | **Vercel** |
| [`packages/shared`](packages/shared) | Types, constants, API contract and formatting used by both | built into each |
| [`supabase/migrations`](supabase/migrations) | Database schema and functions | Supabase |

In production the browser only talks to the Vercel address. Vercel forwards `/api/*` to Render ([`apps/web/vercel.json`](apps/web/vercel.json)), so sign-in cookies stay first-party and no CORS setup is needed. Locally, Vite does the same forwarding.

## Run locally

```bash
npm install
```

With demo data (no database):

```bash
npm run dev
```

With your Supabase project (reads `apps/api/.env`):

```bash
npm run dev:supabase
```

Then open http://localhost:5180/r/DHRJ-STAND-012?s=n (customer page) or http://localhost:5180/admin (agent portal). The API runs on port 4100 behind the web app. On demo data the agent login is `agent@tapreview.test` / `tapreview-demo` (it only exists in `apps/api/data/seed.json`), and everything resets when the API restarts.

To try it on a phone on the same Wi-Fi, set `PUBLIC_BASE_URL=http://<this Mac's IP>:5180` in `apps/api/.env` so stand links point there.

## Database (Supabase)

All commands read `apps/api/.env`. See [`apps/api/.env.example`](apps/api/.env.example) for every setting.

```bash
npm run db:migrate -w @tapreview/api
```

```bash
npm run db:verify -w @tapreview/api
```

```bash
npm run agent:add -w @tapreview/api -- you@example.com "Your Name" admin
```

- `db:migrate` applies new files in `supabase/migrations` once each, in order.
- `db:verify` tests the SQL functions inside a transaction it rolls back and checks the public key can read nothing.
- `agent:add` gives an existing Supabase Auth user access to `/admin`. Create the user first in Supabase → Authentication → Users.

## Deploy

Push the repo to GitHub first, then:

**1. API on Render**
1. Render → **New → Blueprint**, pick the repo. It reads [`render.yaml`](render.yaml) and creates `tapreview-api` in Singapore.
2. Enter the secrets it asks for: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, and `PUBLIC_BASE_URL`, which is the **web** address, e.g. `https://tapreview.pk`.
3. When it's live, check `https://<your-api>.onrender.com/healthz` returns `{"ok":true}`.

**2. Web app on Vercel**
1. If the Render address isn't `https://tapreview-api.onrender.com`, put the real one in the `/api/:path*` rewrite in [`apps/web/vercel.json`](apps/web/vercel.json) and push.
2. Vercel → **Add New → Project**, import the repo, set **Root Directory** to `apps/web`. The framework (Vite), install and build commands come from `vercel.json`.
3. Add your domain (e.g. `tapreview.pk`) in Vercel, and make sure Render's `PUBLIC_BASE_URL` matches it exactly.
   If agents also use another address (e.g. `www.tapreview.pk`), add it to `ALLOWED_ORIGINS` on Render; otherwise sign-in from it is refused.
4. Only production deployments are built (`ignoreCommand` in `vercel.json`). Preview builds would otherwise send real scans and events to the production API.

After the first agent sign-in on production, check the Render log line "agent signed in": its `ip` must be the agent's real address. If it shows a Vercel address instead, adjust `TRUST_PROXY`.

Print stand inserts and write NFC tags only once `PUBLIC_BASE_URL` is the final domain: the address is baked into every tag and QR code.

## Checks

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run build
```
