# secret-share (Express, deployed on Vercel)

Same app as the original Bun/Hono build — zero-knowledge, one-time-view,
auto-expiring secret sharing — rewritten on Express + pnpm to run as a
Vercel serverless deployment. The client-side crypto (`public/crypto.js`)
is untouched: encryption always happens in the browser regardless of what
runs the backend.

## What actually changed, and why (not just a syntax port)

Moving from a single long-running Bun process to Vercel's serverless model
changes some real assumptions, not just framework syntax:

- **Rate limiting moved from in-memory to Redis.** The original in-memory
  `Map` counter only works because one process handles every request. On
  Vercel, concurrent requests can land on different serverless instances
  with separate memory — an in-memory counter would silently stop working
  (looks fine in local testing, does nothing in production). See
  `src/lib/rateLimit.js`.
- **Redis client is cached on `globalThis`**, not created fresh per
  request. Serverless functions can "cold start" a new process at any
  time; without reuse, bursts of cold starts could open far more Redis
  connections than a normal server would. See `src/lib/redis.js`.
- **Static files are served two ways on purpose:** Vercel serves
  `/public` directly from its CDN in production (the Express static
  middleware never even runs for those requests), but `express.static()`
  is still there so `pnpm dev` works locally without needing the Vercel
  CLI.
- **Routing:** `vercel.json` rewrites the known API paths (`/share`,
  `/share/:id`, `/admin/share/:id`, `/health`) to the single serverless
  function in `api/index.js`. Everything else falls through to static
  file serving.

Everything else — atomic burn-on-read via the Lua script, TTL, zero-
knowledge encryption, double-entry-style validation — is unchanged and
re-verified against this version (see Testing below).

## Setup

```bash
pnpm install
cp .env.example .env
```

You need a reachable Redis. For local dev, anything works
(`docker run -p 6379:6379 redis:7-alpine`). **For the actual Vercel
deployment, you need a hosted Redis with a public endpoint** — Vercel
functions can't reach a Redis running on your laptop. Upstash's Redis
(https://upstash.com) is the standard choice: free tier, and its TCP URL
works with `ioredis` exactly like self-hosted Redis does. Put that URL in
`REDIS_URL`.

```bash
pnpm dev
# → http://localhost:3000
```

## Deploying to Vercel

```bash
pnpm dlx vercel        # first deploy, follow the prompts
pnpm dlx vercel --prod # subsequent production deploys
```

Set these as Environment Variables in the Vercel project dashboard (or via
`vercel env add`) before deploying — they won't be read from `.env` in
production:

- `REDIS_URL` — your Upstash (or other hosted Redis) URL
- `ADMIN_TOKEN` — your admin bearer token
- `MAX_TTL_SECONDS`, `MAX_PAYLOAD_BYTES` — optional, have defaults

## Testing

Same manual checks as the original build — confirmed against this Express
version before delivery:

- Create → read once → second read returns 404 (burn-on-read)
- 10 concurrent reads of the same secret → exactly 1 succeeds (atomicity,
  same Lua script as before)
- Invalid TTL → 400; admin delete without token → 401; with correct token
  → 204
- 21 rapid `POST /share` from one IP → the 21st (and beyond) returns 429,
  confirming the Redis-backed limiter actually enforces the window

## API

Unchanged from the original:

```
POST /share
  body: { ciphertext, iv, ttlSeconds, wrappedKey?, wrappedKeyIv?, passphraseSalt?, passphraseIterations? }
  → 201 { id, expiresAt }

GET /share/:id
  → 200 { ciphertext, iv, wrappedKey?, wrappedKeyIv?, passphraseSalt?, passphraseIterations?, createdAt }
  → 404 if missing, expired, or already viewed

DELETE /admin/share/:id
  headers: Authorization: Bearer <ADMIN_TOKEN>
  → 204, or 401/404
```

## Known tradeoffs (same caveats as before, still apply)

- A wrong passphrase still burns the secret — the server never sees the
  passphrase, so it can't verify it before deleting.
- Admin auth is a single static token, fine for one team.
- No audit log.
