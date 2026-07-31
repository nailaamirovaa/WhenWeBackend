# Decisions & assumptions

Defaults chosen where the spec left a decision open, plus anything a future maintainer should know before changing behavior.

## Conventions

- **Casing**: all request/response JSON bodies are `snake_case`. Services and Prisma models stay `camelCase` (idiomatic TS/Prisma); a global `SnakeCaseInterceptor` (`src/common/interceptors/snake-case.interceptor.ts`) recases every response recursively before it leaves the process. Keys named `props`, `template`, `raw_payload`, `details`, `payload` are recased at the top level but their *contents* are left untouched, since those are opaque JSON blobs (analytics props, recurring templates, Apple's raw payloads) rather than our own field names.
- **IDs**: Prisma has no built-in UUIDv7 generator, so every model uses `@default(uuid())` (v4) rather than the spec's "v7 preferred". Swapping to v7 later is a generator-level change, not a schema shape change.
- **Errors**: every thrown error funnels through `HttpExceptionFilter` into `{ error: { code, message, details } }` — see `src/common/errors/app.exception.ts` for the typed subclasses (`RequiresProException`, `ValidationException`, etc.).

## Auth

- **No phone auth.** The original spec's phone OTP flow was dropped in favor of Sign in with Apple + Sign in with Google only — both identity providers verify a client-supplied identity token (`identity_token` / `id_token`) against the provider's real JWKS, find-or-create the `User` by `appleUserId`/`googleUserId`, and issue the same token pair either way. `User` no longer has a phone field at all.
- Refresh tokens are stored as `${rowId}.${secret}` — the row id is a cheap lookup key, the secret is argon2-hashed at rest (`src/modules/auth/refresh-token.util.ts`). Reusing an already-rotated token revokes every session for that user (theft detection), per §10.
- `GoogleIdentityService` mirrors `AppleIdentityService` exactly (verify signature + issuer + audience via `jose`'s `createRemoteJWKSet`, against `https://www.googleapis.com/oauth2/v3/certs`). `GOOGLE_CLIENT_ID` accepts a comma-separated list if you issue tokens from more than one OAuth client (e.g. iOS + web).

## Tokenless web members

- `MemberTokenService` (HMAC, no expiry) is the tokenless RSVP responder's identity — it's how the web page proves "I'm the same person who RSVP'd earlier" without an account. It's long-lived by design (people revisit the RSVP link for months).
- `SignedTokenService` (HMAC, short TTL) is a *different* token used only to authorize a WebSocket connection to one event's realtime room from the web page. Short-lived on purpose — it's not an identity, just view access.
- `POST /groups/:id/members/claim` expects a `member_token` (not a bare membership id) specifically so claiming an existing tokenless membership requires proof of having answered the RSVP, not just guessing an id.

## Capacity, waitlist, and confirmation

- `Rsvp.response` always reflects the member's *stated* intent (`going`/`maybe`/`not_going`). Whether a `going` response actually occupies a capacity slot is tracked separately via `WaitlistEntry.state === 'waiting'`. This means "going count" for confirmation/capacity purposes = `going` RSVPs minus anyone currently waitlisted — see `EventsService.computeCounts`.
- The `confirmed`/`open` toggle compares that same capacity-respecting count against `min_players`, in both directions (drops back to `open` if attendance falls below the threshold after a cancellation).
- `waitlist_enabled` on event creation is silently forced to `false` for non-Pro organizers rather than rejecting the whole request — `capacity`/`min_players` themselves are treated as core free-tier scheduling features (the "Game on" moment is core value even for free users); only the *managed* waitlist automation and its dedicated screen are Pro-gated per §5.6.
- "Same event created a second time manually" (`paywall_trigger: repeat_event`) is a heuristic, not a hard rule: same weekday and within an hour of another non-recurring event created in the same group in the last 30 days. It's a soft nudge returned alongside the created event, not a blocker.

## Entitlements — billing/payments removed for now

- **Payments (cost tracking) and Billing (StoreKit + App Store Server Notifications) have been removed entirely** — no `EventCharge`, `Subscription`, or `EventPass` models, no `/billing/*` or `/events/:id/costs*` endpoints. These are being rebuilt separately later.
- The Pro/free distinction itself was **kept**, deliberately, so Recurring and Stats don't need rework when billing comes back: `User.isPro` is now just a plain boolean column with no mechanism to set it to `true` via the API (there's no purchase flow anymore). `EntitlementService.isPro(userId)` reads that column directly. Every group defaults to free, so `POST /groups/:id/recurring` and `GET /groups/:id/stats*` currently 403 with `requires_pro` for everyone — that's expected, not a bug, until billing is reintroduced (at which point something — an admin action, a reinstated billing module, whatever — needs to flip that column).
- `Event.cost_per_person` / `currency` fields were removed from the schema along with Payments, since they only existed to support cost-splitting.
- There is one paying Organizer per group by design, so when billing does come back, group-level Pro features should check **the group owner's** entitlement, not the requesting member's — `POST /groups/:id/recurring` already does this correctly since only the organizer can call it (`GroupAuthzService.requireOrganizer` runs first), and `StatsService` explicitly checks `entitlementService.isPro(group.ownerId)` rather than the viewing member's own status.

## Open question for when Payments is rebuilt: how cost is modelled

The removed `Event.cost_per_person` field assumed **per-head pricing** — a fixed amount each person owes, with the total derived as `perPerson × attendees`. For WhenWe's actual activities that's backwards most of the time.

Two genuinely different models:

- **Per-head** (poker buy-in, per-person gym entry): `costPerPerson` is fixed, total is derived.
- **Flat-total** (pitch rental, court booking, a case of drinks): `totalCost` is fixed, and **per-person is derived from the attendee count — so it moves as RSVPs change.**

Most of the supported activity types (football, badminton, board games, gaming) are venue rentals, i.e. flat-total. Football especially, which is the headline use case. The iOS mock still carries the old assumption and shows it in a self-contradictory label: `"₼5 per player · pitch fee"` — a flat venue fee rendered as a fixed per-player amount.

**Why this isn't just a display concern.** A derived per-person amount is a moving target for settlement:

> Pitch is 70₼. 10 going → 7₼ each. Emin pays 7₼. Two drop out → now 8.75₼ each. Is Emin "paid"?

That is what breaks a `paid: Bool` ledger. Two mitigations, and both are worth doing:

1. **Estimate, then lock.** Show "≈7₼ each" while the event is open, and freeze the split at a defined moment — event confirmation, or an explicit "Settle up" action by the organizer. After locking, amounts don't move even if attendance does.
2. **Store amounts, not booleans.** `amountOwed` + `amountPaid` per member instead of `paid: Bool`, so a re-split just recomputes `outstanding = owed − paid`, and partial/overpayment falls out for free.

Rough shape to aim for:

```
Event.costMode: "fixed_per_person" | "split_total"
Event.costAmount: Int          // minor units, interpreted per costMode
Event.currency: String         // the iOS UI currently hardcodes ₼
Event.costLockedAt: DateTime?  // when the split froze

EventCharge { eventId, membershipId, amountOwed, amountPaid, paidAt, markedBy }
```

Money stays `Int` minor units, never `Double` — the original spec got that right. If carrying `costMode` isn't worth the complexity, default to `split_total`; per-head is expressible as `total = perHead × expectedCount` anyway.

**Related wrinkle:** `Rsvp.guest_count` already exists (+N guests). If a member brings 2 friends they almost certainly owe 3 shares, which means the split should divide by **head count** (`going + guests`), not member count. Decide this at the same time — it changes the formula.

**Near-term iOS consequence:** the Create Event screen currently asks for "cost per person" (`CreateEventViewModel.costPerPerson`, wired to a `TextField` in `CreateEventOptionsStepView`). Under `split_total` that input becomes "total cost" — different label, different semantics, and `costPerPerson` becomes a computed display value rather than an input. The field is currently unwired (no cost field exists on `CreateEventRequestDTO`), so nothing is broken, but this should be settled before that screen is finalized.

## Notifications

- The schema (§3.8) defines exactly five preference booleans. Two behaviors from §5.10/§7 don't have their own toggle, so they're folded into existing categories rather than growing the schema:
  - `waitlist_promoted` and the pre-event "you're going, see you there" reminder aren't separately toggleable; the latter reuses `day_before_nudge`.
  - "Game on" (min-players reached) *is* `game_confirmed`, and is the one category that bypasses quiet hours by default (`BYPASS_QUIET_HOURS` in `notifications.service.ts` — a code-level set, since the spec says "make this configurable" without specifying where that config lives).
- Rapid RSVP changes are coalesced by a 30-second Redis dedupe key per `(category, event_id)` — the second push attempt within that window is suppressed rather than queued, which is a pragmatic reading of "collapse into one coalesced update."

## Analytics

- The "weekly active group" north-star metric (§11) is computed as a Prisma aggregation query on demand (`AnalyticsService.getWeeklyActiveGroups`) rather than a real Postgres materialized view, to avoid an extra migration for v1. The nightly stats-rollup job caches its result to Redis; swap the query body for a `REFRESH MATERIALIZED VIEW` read if/when volume demands it.

## Share card image

- `GET /og/event/:share_slug.png` renders a self-contained SVG (`Content-Type: image/svg+xml`) rather than a rasterized PNG — adding a native rasterizer (`sharp`/`resvg`) is a drop-in swap behind the same route once that dependency is approved for the deploy target. The payload shape (title/time/place/deep link) is final; only the pixel encoding is a placeholder.

## Build tooling

- `tsconfig.json` (dev/tests, no `rootDir` restriction) and `tsconfig.build.json` (production build, `rootDir: src`, excludes `*.spec.ts`) are split per the standard Nest CLI convention — `nest-cli.json` points at the build config. `incremental` is intentionally `false`: an incremental build combined with `deleteOutDir` was observed to silently emit a near-empty `dist/` after an unrelated cache invalidation; disabling it trades a few seconds of rebuild time for a build that can't go stale silently.

## What's implemented but unverified against live third parties

Everything below compiles, type-checks, and follows the documented protocol, but couldn't be exercised against real Apple/Google infrastructure from this environment (no real OAuth credentials or signed identity tokens available here):

- APNs delivery via the real HTTP/2 token-based client (`Http2ApnsProvider`) — defaults to `APNS_PROVIDER=console`, which logs instead of sending.
- Sign in with Apple identity token verification (`AppleIdentityService`) — implemented against Apple's real JWKS endpoint, untested against a real signed token.
- Sign in with Google identity token verification (`GoogleIdentityService`) — implemented against Google's real JWKS endpoint, untested against a real signed token.

Everything else — groups, events, tokenless web RSVP, realtime broadcast, waitlist/capacity/confirmation logic, notification quiet-hours/dedupe, and the free-tier group paywall — was run end-to-end against a real local Postgres 16 + Redis 7 during development (not mocked), including a live WebSocket client watching `rsvp.updated`/`event.confirmed` land within the required ~1s. The golden-path e2e test exercises Apple sign-in with a stubbed `AppleIdentityService` (same technique as testing Google would use) so the rest of the flow can run without a real Apple-signed token.
