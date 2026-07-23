# WhenWe Backend

Backend API for **WhenWe** — an iOS social event-planning app for friend groups with recurring activities. One **Organizer** runs everything from the iOS app; **Members** respond to invites through a tokenless mobile web page.

Built with NestJS + Prisma (PostgreSQL) + Redis (cache, rate-limit, BullMQ, Socket.IO adapter) + BullMQ (background jobs) + Socket.IO (realtime).

> **Note:** Payments and Billing (StoreKit subscriptions) are not part of this backend right now — they're being rebuilt separately. The Pro/free distinction still exists (`User.isPro`), but nothing in the API can currently set it to `true`. See [`DECISIONS.md`](./DECISIONS.md) for details.

See [`DECISIONS.md`](./DECISIONS.md) for the assumptions and defaults chosen where the spec left something open.

## Quick start (Docker)

```bash
cp .env.example .env
docker-compose up --build
```

This boots Postgres, Redis, and the API in one command, applies migrations, seeds demo data, and starts listening on `:3000`. API docs (OpenAPI) are at `http://localhost:3000/docs`.

## Local development (without Docker)

Requires Postgres 16 and Redis 7 running locally (e.g. `brew install postgresql@16 redis`).

```bash
npm install
cp .env.example .env   # edit DATABASE_URL / REDIS_URL if not using the defaults
npx prisma migrate dev # creates the DB schema
npx prisma db seed     # optional demo data
npm run start:dev
```

The API listens on `http://localhost:3000` by default (`PORT` in `.env`). Health checks: `GET /healthz` (liveness), `GET /readyz` (checks DB + Redis).

## Project layout

```
/src
  /modules       one folder per domain: auth, users, groups, events, rsvp, recurring,
                 waitlist, availability, stats, notifications, web, widget, support,
                 analytics, realtime
  /common        guards, interceptors, error filter, pagination, config, entitlement,
                 tokens (member/share/signed HMAC tokens), authz
  /jobs          BullMQ processors: recurring materializer, reminders, waitlist sweep,
                 confirmed watcher, token hygiene, stats rollup
/prisma          schema.prisma + migrations + seed.ts
/test            e2e specs (golden path)
```

Every feature module follows the same shape: `*.module.ts`, `*.controller.ts`, `*.service.ts`, `dto/*.dto.ts`.

## Auth flow

- **Sign in with Apple**: `POST /api/v1/auth/apple` with `{ identity_token, full_name? }`.
- **Sign in with Google**: `POST /api/v1/auth/google` with `{ id_token, full_name? }`.
- Both verify the identity token against the provider's real JWKS, then return `{ user, is_new, tokens: { access_token, refresh_token, expires_in } }`. Use `Authorization: Bearer <access_token>` on subsequent requests; refresh via `POST /api/v1/auth/refresh`.
- There's no phone/OTP auth — the app only supports Apple + Google sign-in.

## Exercising the golden path manually

```bash
# 1. Sign in with Apple (use a real identity_token from a device/simulator)
curl -X POST localhost:3000/api/v1/auth/apple -H 'Content-Type: application/json' \
  -d '{"identity_token":"<real Apple identity_token>","full_name":"Alex Organizer"}'
# -> save tokens.access_token as $TOKEN

# 2. Create a group (free tier allows exactly one active group)
curl -X POST localhost:3000/api/v1/groups -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Sunday Football","activity_type":"football"}'

# 3. Create an event with a minimum-players threshold
curl -X POST localhost:3000/api/v1/groups/<group_id>/events -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"starts_at":"2026-08-01T19:00:00Z","time_zone":"UTC","min_players":2,"capacity":10}'
# -> note the returned share_slug

# 4. Simulate the tokenless web RSVP page
curl localhost:3000/w/<share_slug>
curl -X POST localhost:3000/api/v1/public/events/<share_slug>/rsvp -H 'Content-Type: application/json' \
  -d '{"name":"Jordan","response":"going"}'
curl -X POST localhost:3000/api/v1/public/events/<share_slug>/rsvp -H 'Content-Type: application/json' \
  -d '{"name":"Sam","response":"going"}'
# event auto-confirms once `going` reaches min_players — verify via:
curl localhost:3000/api/v1/events/<event_id> -H "Authorization: Bearer $TOKEN"

# 5. A second group is blocked behind the Pro paywall
curl -X POST localhost:3000/api/v1/groups -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Second Group","activity_type":"poker"}'
# -> 403 { "error": { "code": "requires_pro", "details": { "paywall_trigger": "second_group" } } }
```

Realtime: connect a Socket.IO client to `ws://localhost:3000/realtime` with `auth: { token: <realtime_token from the /w/:slug response> }` (web) or `auth: { token: <access_token> }` (app) to watch `rsvp.updated` / `event.confirmed` land live.

## Tests

```bash
npm test          # unit tests — no external services required
npm run test:cov  # with coverage
npm run test:e2e  # golden-path e2e — requires DATABASE_URL/REDIS_URL pointed at a real Postgres+Redis
```

The e2e spec (`test/golden-path.e2e-spec.ts`) drives the full flow above through real HTTP + a real Socket.IO client and asserts on it end-to-end: Apple sign-in (stubbed `AppleIdentityService`, no real Apple token needed) → create group → create event → tokenless web RSVP → realtime counter update → auto-confirm at `min_players` → second group blocked with `requires_pro`.

## Background jobs

All scheduled automatically on boot (`src/jobs/jobs.scheduler.ts`) as repeatable BullMQ jobs against the shared `jobs` queue: recurring materializer (15m), reminders (15m), waitlist sweep (5m), confirmed watcher (5m), token hygiene (24h), stats rollup (24h). To run workers in a separate process from the HTTP API, use `npm run worker` (`src/jobs/worker.main.ts`) — the default `docker-compose.yml` runs both in the single `api` process.

## Environment variables

See [`.env.example`](./.env.example) for the full list with defaults. Notable toggles:

- `APPLE_CLIENT_ID` / `APPLE_KEYS_URL` / `APPLE_ISSUER`: Sign in with Apple verification config.
- `GOOGLE_CLIENT_ID` / `GOOGLE_KEYS_URL`: Sign in with Google verification config (`GOOGLE_CLIENT_ID` accepts a comma-separated list for multiple OAuth clients).
- `APNS_PROVIDER`: `console` (default, logs pushes) or `http2` (needs `APNS_*` vars + a `.p8` key).

## API docs

OpenAPI 3.1 spec auto-generated and served at `/docs` (Swagger UI) and `/docs-json` (raw spec) whenever the server is running.
