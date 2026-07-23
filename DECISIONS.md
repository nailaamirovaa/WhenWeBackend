# Decisions & assumptions

Defaults chosen where the spec left a decision open, plus anything a future maintainer should know before changing behavior.

## Conventions

- **Casing**: all request/response JSON bodies are `snake_case`. Services and Prisma models stay `camelCase` (idiomatic TS/Prisma); a global `SnakeCaseInterceptor` (`src/common/interceptors/snake-case.interceptor.ts`) recases every response recursively before it leaves the process. Keys named `props`, `template`, `raw_payload`, `details`, `payload` are recased at the top level but their *contents* are left untouched, since those are opaque JSON blobs (analytics props, recurring templates, Apple's raw payloads) rather than our own field names.
- **IDs**: Prisma has no built-in UUIDv7 generator, so every model uses `@default(uuid())` (v4) rather than the spec's "v7 preferred". Swapping to v7 later is a generator-level change, not a schema shape change.
- **Errors**: every thrown error funnels through `HttpExceptionFilter` into `{ error: { code, message, details } }` — see `src/common/errors/app.exception.ts` for the typed subclasses (`RequiresProException`, `ValidationException`, etc.).

## Auth

- Refresh tokens are stored as `${rowId}.${secret}` — the row id is a cheap lookup key, the secret is argon2-hashed at rest (`src/modules/auth/refresh-token.util.ts`). Reusing an already-rotated token revokes every session for that user (theft detection), per §10.
- OTP codes are argon2-hashed, single-use, rate-limited by a resend cooldown and a max-attempts lock (`PhoneVerification`).
- `SMS_PROVIDER=console` (default) logs OTP codes instead of sending real SMS — flip to `twilio` once credentials are configured.

## Tokenless web members

- `MemberTokenService` (HMAC, no expiry) is the tokenless RSVP responder's identity — it's how the web page proves "I'm the same person who RSVP'd earlier" without an account. It's long-lived by design (people revisit the RSVP link for months).
- `SignedTokenService` (HMAC, short TTL) is a *different* token used only to authorize a WebSocket connection to one event's realtime room from the web page. Short-lived on purpose — it's not an identity, just view access.
- `POST /groups/:id/members/claim` expects a `member_token` (not a bare membership id) specifically so claiming an existing tokenless membership requires proof of having answered the RSVP, not just guessing an id.

## Capacity, waitlist, and confirmation

- `Rsvp.response` always reflects the member's *stated* intent (`going`/`maybe`/`not_going`). Whether a `going` response actually occupies a capacity slot is tracked separately via `WaitlistEntry.state === 'waiting'`. This means "going count" for confirmation/capacity purposes = `going` RSVPs minus anyone currently waitlisted — see `EventsService.computeCounts`.
- The `confirmed`/`open` toggle compares that same capacity-respecting count against `min_players`, in both directions (drops back to `open` if attendance falls below the threshold after a cancellation).
- `waitlist_enabled` on event creation is silently forced to `false` for non-Pro organizers rather than rejecting the whole request — `capacity`/`min_players` themselves are treated as core free-tier scheduling features (the "Game on" moment is core value even for free users); only the *managed* waitlist automation and its dedicated screen are Pro-gated per §5.6.
- "Same event created a second time manually" (`paywall_trigger: repeat_event`) is a heuristic, not a hard rule: same weekday and within an hour of another non-recurring event created in the same group in the last 30 days. It's a soft nudge returned alongside the created event, not a blocker.

## Entitlements

- There is one paying Organizer per group, so group-level Pro features check **the group owner's** subscription, not the requesting member's:
  - `GET/POST /events/:id/costs` and `GET /groups/:id/stats*` use `EntitlementService.eventUnlocked` / a direct owner check, so a free member can view Pro-organizer content, and a Pro organizer's group works for all its members.
  - `POST /groups/:id/recurring` uses the generic `@RequiresPro()` guard (checks the caller's own subscription) because only the organizer can call it in the first place (`GroupAuthzService.requireOrganizer` runs first).

## Notifications

- The schema (§3.8) defines exactly five preference booleans. Two behaviors from §5.10/§7 don't have their own toggle, so they're folded into existing categories rather than growing the schema:
  - `waitlist_promoted` and the pre-event "you're going, see you there" reminder aren't separately toggleable; the latter reuses `day_before_nudge`.
  - "Game on" (min-players reached) *is* `game_confirmed`, and is the one category that bypasses quiet hours by default (`BYPASS_QUIET_HOURS` in `notifications.service.ts` — a code-level set, since the spec says "make this configurable" without specifying where that config lives).
- Rapid RSVP changes are coalesced by a 30-second Redis dedupe key per `(category, event_id)` — the second push attempt within that window is suppressed rather than queued, which is a pragmatic reading of "collapse into one coalesced update."

## Billing

- App Store JWS payloads (StoreKit 2 signed transactions, App Store Server Notifications v2) are verified by walking the `x5c` certificate chain with Node's built-in `X509Certificate` (link-by-link signature + validity-window checks), rather than pulling in a third-party Apple-specific JWT library. Root-of-trust pinning against Apple's Root CA is best-effort: if `APPSTORE_ROOT_CERTS_PATH` isn't configured, chain-link and expiry checks still run, but the final hop isn't pinned to a known Apple root (logged as a warning).
- Webhook notifications can only be attributed to a `Subscription` row that already exists (created by a prior `POST /billing/verify` call), matched on `originalTransactionId`. Apple's recommended way to attribute a *cold* notification (one that arrives before the app ever calls `/verify`) is `appAccountToken`, which isn't wired up in this pass — such notifications are logged and skipped. Flagged here as the one known gap in the billing flow.
- The "weekly active group" north-star metric (§11) is computed as a Prisma aggregation query on demand (`AnalyticsService.getWeeklyActiveGroups`) rather than a real Postgres materialized view, to avoid an extra migration for v1. The nightly stats-rollup job caches its result to Redis; swap the query body for a `REFRESH MATERIALIZED VIEW` read if/when volume demands it.

## Share card image

- `GET /og/event/:share_slug.png` renders a self-contained SVG (`Content-Type: image/svg+xml`) rather than a rasterized PNG — adding a native rasterizer (`sharp`/`resvg`) is a drop-in swap behind the same route once that dependency is approved for the deploy target. The payload shape (title/time/place/deep link) is final; only the pixel encoding is a placeholder.

## Build tooling

- `tsconfig.json` (dev/tests, no `rootDir` restriction) and `tsconfig.build.json` (production build, `rootDir: src`, excludes `*.spec.ts`) are split per the standard Nest CLI convention — `nest-cli.json` points at the build config. `incremental` is intentionally `false`: an incremental build combined with `deleteOutDir` was observed to silently emit a near-empty `dist/` after an unrelated cache invalidation; disabling it trades a few seconds of rebuild time for a build that can't go stale silently.

## What's implemented but unverified against live third parties

Everything below compiles, type-checks, and follows the documented protocol, but couldn't be exercised against Apple's real infrastructure from this environment (no Apple Developer credentials/devices available here):

- APNs delivery via the real HTTP/2 token-based client (`Http2ApnsProvider`) — defaults to `APNS_PROVIDER=console`, which logs instead of sending.
- Sign in with Apple identity token verification (`AppleIdentityService`) — implemented against Apple's real JWKS endpoint, untested against a real signed token.
- App Store Server API calls and Server Notifications v2 signature verification — implemented against Apple's real host/JWS format, untested against a real notification.

Everything else — phone OTP auth, groups, events, tokenless web RSVP, realtime broadcast, waitlist/capacity/confirmation logic, notification quiet-hours/dedupe, and the free-tier group paywall — was run end-to-end against a real local Postgres 16 + Redis 7 during development (not mocked), including a live WebSocket client watching `rsvp.updated`/`event.confirmed` land within the required ~1s.
