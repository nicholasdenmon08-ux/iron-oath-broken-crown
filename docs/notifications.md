# Real-world notifications (P1)

Status: built on branch `phase3-notifications`. Not deployed.

What works now:
- Web Push, with no new dependency;
- in-game notices;
- the live `/events` stream.

Email and SMS are interfaces only. Each waits on a decision by Nicholas (see "Decisions for Nicholas").

## Architecture

```
game code / scanner ──notify(w, accountId, {kind, ...})──► record in w.notify.records[accountId]
                                                             │
                     ┌───────────────────────────────────────┼───────────────────────────────┐
                     ▼                                       ▼                               ▼
          in-game notice (/notices)              push deliveries (queued)          digest items (queued)
          seen / acknowledged in game            dispatcher → push service         → one digest push
                     │
          SSE hint on /events ("notice", id only) → client re-reads /notices
```

**Modules**

| File | Role |
|---|---|
| `notifications.js` | Kinds, categories, preferences, quiet hours, dedup, the delivery queue and dispatcher, delivery records, the critical-event scanner, and the `notify()` hook. |
| `webpush.js` | VAPID (RFC 8292, ES256 JWT) and payload encryption (RFC 8291 aes128gcm) using only `node:crypto`. It is checked against the RFC 8291 test vector. No `web-push` dependency was needed. |
| `events.js` | The SSE hub: stream tickets, caps, heartbeat, clock ticks and `closeAll()`. |
| `release-notices.js` | `/notices` includes unacknowledged notification records. `/notices/read` on an `n-…` id records the player's acknowledgment. |
| `sw.js` (`io-sw-2`) | `push` and `notificationclick` handlers. Install and activate are unchanged. |
| `notify-ui.js` | The Notifications settings card, push subscription on this device, and the live stream with its polling fallback. |
| `account-ui.js` | Adds a "Notification settings" button and `openNotifications()`. |
| `nav-shell.js` | Adds a "Notifications" account-menu item. |

**Persistence.** Everything lives in `w.notify`, which is saved with the world in both JSON and SQLite:
- `prefs`
- `subs`
- `records` (each with its `deliveries`)
- `digest`
- `vapid` (only when the keys are not in the environment)

The queue is therefore the records themselves, and it survives restarts.

**Dispatcher.** A timer (every 15 s, `NOTIFY_DISPATCH_MS`) drains due deliveries. Every fourth pass, and after every world tick, it also runs the critical-event scanner.
- It always reads the *current* world.
- After each network await it finds the delivery again by id. A request rollback or backup restore that replaced `w` is respected, and a result for a delivery that no longer exists is dropped.
- An in-memory in-flight set stops a delivery being sent twice at the same time.
- `/notify/test` and each world tick trigger an immediate pass.

**Retries.**
- Failures retry with backoff: 30 s × 2^(n−1), capped at 30 min, and never sooner than the push service's `Retry-After`.
- After 6 attempts the delivery is `failed`.
- A 404 or 410 removes the device and fails the delivery.
- 400, 401, 403 and 413 fail at once.
- A delivery whose real-world deadline (`respondBy`, or the TTL: critical 24 h, important 12 h, routine 6 h) passes before it is sent becomes `expired`.

**Shutdown.** On SIGTERM or SIGINT the server closes every `/events` stream (sending `shutdown`) and exits. Every world change is already saved synchronously.

`server.requestTimeout` (15 s) covers only receiving the request, so it does not cut long-lived streams. This was checked with a stream kept open well past the timeout.

### Delivery records: sent is not received

Each record has one delivery per channel and device. A delivery's status is one of:

| Status | Meaning |
|---|---|
| `queued` | Waiting for its time: now, after quiet hours, or after a backoff. |
| `sent` | The next hop accepted it. For push that is the push service (HTTP 201). For a digest item it means the item was put in a digest. **It is not proof that the device showed it.** |
| `failed` | Permanent failure, or retries exhausted. |
| `expired` | The deadline passed first, or the player acknowledged in game first. |
| `suppressed` | Not attempted, with a reason: minor account, push off, no device, category off, or provider not approved. |

Receipt is recorded separately, and only from the player:
- `seenAt`: the in-game notice was displayed.
- `clickedAt`: the system notification was tapped. This is reported by the service worker with a per-record click token, and is not an acknowledgment.
- `acknowledgedAt`: the player pressed Acknowledge in game while signed in.

`acknowledgment(w, id)` returns `{deliveredExternally, seen, clicked, acknowledged, acknowledgedAt, respondBy, overdue}`. **Critical, irreversible political outcomes must use `acknowledged` (and `overdue`). They must never use `deliveredExternally`.**

## Categories and kinds

There are three severities:
- **critical**: never held for a digest. It can break quiet hours only if the player opts in.
- **important**: sent immediately, or put in a digest.
- **routine**: put in a digest by default, or sent immediately.

| Kind | Category | Severity | Source |
|---|---|---|---|
| `siege.incoming` | military | critical | Scanner: `w.sieges[region]` on a region the player owns. |
| `holding.threat` | military | critical | Scanner: an active rising against the player (`w.rebellions`), or an army at war marching on the player's region. |
| `captivity` | captivity | critical | Scanner: `w.warLedger.captives[actor]`. |
| `politics.removal` | politics | critical | **Called by the Right of Absence worker** (see "Integration hook"). |
| `succession.crisis` | succession | critical | Scanner: an active rival claim against the player's seat (`w.succession.claims`). |
| `finance.distress` | finance | critical | Scanner: negative gold, or rent arrears of at least two weeks. |
| `politics.update` | politics | important | For game code. |
| `estate.update` | estate | routine | For game code. |
| `correspondence.letter` | correspondence | routine | Scanner: a letter delivered to the player and not yet read. |
| `notify.test` | system | routine | The test button. Limited to one a minute and 5 an hour. |

A `social` category exists for later player invitations. It is off by default, and a minor's account never receives it.

**Deduplication.** Each event has a stable `dedupeKey`, for example `siege:<region>:<attacker>`, `captivity:<actor>:<day>` or `claim:<id>`. A second `notify()` with the same key inside the window (24 h by default, and longer for sieges and captivity) returns the existing record and creates nothing new.

**Preferences.** Each account sets the following. Unknown keys and wrong types are refused, so preferences can never hold free text.
- A category × severity table, which decides what reaches devices. Everything always appears in game.
- Quiet hours (`start` and `end`, as HH:MM) in the player's own IANA timezone, validated with `Intl`.
- `criticalBreaksQuiet`, off by default.
- A mode for important and routine events: immediate or digest.
- Digest frequency (hourly or daily) and the hour for a daily digest, in local time.

Quiet hours are checked again at send time, so DST changes are handled.

## Privacy and safety rules

- **Lock-screen privacy.** A push payload is only `{title, body, url, tag, nid, ct}`.
  - The title and body are generic, chosen by severity: for example "An urgent matter needs your attention in the realm."
  - `url` is an in-game link (`/#notices`).
  - It never carries names, places, amounts or the kind of event. A test asserts this for every kind.
  - The detail is shown only in game, to the signed-in player.
- **No free text from other players.** Titles and text come from `KINDS`, which is server-authored. `serverDetail` is for server-authored game text only. It is stripped of control characters and `<>`, and capped at 280 characters. The free-text lock is unchanged.
- **Minors** (`ageBand === 'minor'`):
  - in-game notices only;
  - push subscription, email and SMS are all refused;
  - the `social` category is never created for them;
  - the settings card shows no device controls, and the VAPID key is not sent.
- **Email** needs a verified adult account and an approved provider. **SMS** cannot be enabled, and no phone number is collected.
- **Endpoints are client-supplied.** The server only POSTs to known push services: FCM, Mozilla, Apple and Windows (`NOTIFY_PUSH_HOSTS` can add more). The endpoint must use `https` on port 443 with no credentials. This stops the server being used to POST to arbitrary URLs.
- Endpoints, subscription keys and click tokens are never returned to the client.
- **One device, one account.** When a browser subscribes for another character, it is removed from the previous account.
- **SSE.**
  - The session token never goes in a URL.
  - `POST /events/ticket` (with a session) returns a random ticket. The ticket is single-use, expires after 30 s, is stored only as a SHA-256 hash in memory (never in the world), and is bound to that session.
  - A stream closes when its session is signed out or expires; this is checked on every heartbeat.
  - Events carry only ids, severities and day numbers.

## VAPID key handling

- **Production.** Set both `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` as Railway variables. They use the web-push format: a base64url raw P-256 public point and a base64url 32-byte private scalar. Also set `VAPID_SUBJECT` to a real contact (`mailto:` or `https:`); Apple may reject placeholder subjects. To generate a pair locally without committing it:
  `node -e "import('./webpush.js').then(m=>console.log(m.generateVapidKeys()))"`
  Paste the two values into Railway; do not save them in the repo.
- **Fallback.** If the variables are absent, a pair is generated on first use and kept in `w.notify.vapid`, which is saved with the world and its backups. Restoring a backup made before the keys existed would mint new keys. Existing subscriptions would then fail (403), and players would need to press "Re-check this device". The environment variables avoid this.
- The private key is never logged, never returned by any route, and never sent to a client. `GET /notify` returns only the public key. A mismatched or malformed pair is refused whenever the keys are loaded, and push stays off; the log line names no key.
- `NOTIFY_PUSH=off` disables outbound push, for QA worlds and tests.

## Routes

| Route | Auth | Purpose |
|---|---|---|
| `GET /notify` | session | Preferences, devices (service name only), history with delivery statuses, public VAPID key, and channel availability. |
| `POST /notify/prefs` `{prefs}` | session | Patch preferences. Strictly validated. |
| `POST /notify/subscribe` `{subscription:{endpoint,keys:{p256dh,auth}}}` | session | Register this device. Refused for minors and unknown push hosts. |
| `POST /notify/unsubscribe` `{id}` | session | Remove a device, by id or endpoint. |
| `POST /notify/test` | session | Test notification. Limited to one a minute and 5 an hour. |
| `POST /notify/ack` `{id}` | session | Acknowledge. `/notices/read` does the same for `n-…` ids. |
| `POST /notify/seen` `{ids}` | session | Record that the in-game notice was displayed. |
| `POST /notify/click` `{id, t}` | click token | From the service worker. Records `clickedAt` only. |
| `POST /events/ticket` | session | Single-use stream ticket, valid for 30 s. |
| `GET /events?ticket=…` | ticket | SSE stream. Events: `hello`, `notice` `{id, severity}`, `clock` `{day, nextTickAt}`, `signedout`, `shutdown`; heartbeat `: hb` every 25 s. |

**SSE caps and settings.**
- `SSE_PER_ACCOUNT` (default 3): over the cap, a new stream gets 429.
- `SSE_MAX` (default 200): over the cap, a new stream gets 503 and the client keeps polling.
- `SSE_HEARTBEAT_MS` (default 25 s).

**Client.**
- After sign-in, `pollNotices` lazily loads `notify-ui.js` and starts the stream.
- While the stream is connected, the 30 s poll is skipped; when it is not, polling continues as before.
- On error the client fetches a fresh ticket, with backoff from 5 s up to 5 min.

Railway's handling of long-lived streams has not been verified on the alpha service; heartbeats and the polling fallback cover it.

## Integration hook (for the Right of Absence worker, branch phase3-absence)

```js
import {notify, notifyActor, acknowledgment, registerKind} from './notifications.js';
const n = notifyActor(w, actorId, {kind: 'politics.removal', dedupeKey: 'removal:' + caseId,
  respondBy: Date.now() + 72 * 3600e3});            // real-world deadline (epoch ms)
// later, before any irreversible step:
const a = acknowledgment(w, n.id);                  // {acknowledged, acknowledgedAt, overdue, deliveredExternally, ...}
```

- `notify(w, accountId, spec)` returns `{id, duplicate}`, or `{suppressed: reason}` for a minor's account in adult-only categories.
- To get new server-authored text, call `registerKind('politics.removal-vote', {category: 'politics', severity: 'critical', title, text, link: '/#governance'})`.
- The proceeding must record `acknowledgment(...).acknowledged` (or the player's in-game answer) as notice served. It must not treat a notification that was sent, or even clicked, as notice served.

## iOS and iPadOS

- Web Push works only for a web app added to the Home Screen (iOS/iPadOS 16.4 or later), opened from that icon. `manifest.webmanifest` already has `display: standalone`.
- In a Safari tab the card explains how to add the app to the Home Screen; the "Enable" button stays hidden.
- The permission prompt is only ever shown from a button press.

## Decisions for Nicholas

1. **Email provider (HTTPS API only).**
   - Railway blocks SMTP on Hobby.
   - The candidate is Resend (free tier: 100 emails a day and 3,000 a month), with Postmark or Mailgun as alternatives.
   - It needs a sign-up and DNS records, so it needs your approval.
   - Until then `emailTransport()` is `disabled`; `NOTIFY_EMAIL_TRANSPORT=console` (development only) logs a template id and a hashed account id, never an address.
   - Once you approve, the work is a `fetch` call in `emailTransport()` and a server-authored template per kind.
2. **SMS for critical events.**
   - This costs per message, so it needs your approval of the cost and of a provider.
   - No interface collects phone numbers.
   - `smsTransport` is disabled, and `setPrefs({sms: true})` is refused.
3. **The `VAPID_SUBJECT` contact**, plus the VAPID variables on Railway (see "VAPID key handling").

## Tests

| File | Covers |
|---|---|
| `tests/notifications.test.js` | The RFC 8291 vector; VAPID JWT verification; key handling; the endpoint allow-list; push headers; preferences; quiet hours and timezones; dedup; retries, backoff and Retry-After; expiry; rollback during a send; delivery records (sent, seen, clicked, acknowledged); minors; payload privacy; digests; the scanner; save round-trip. |
| `tests/events.test.js` | Tickets are single-use, expire, and need a live session; caps; heartbeat sign-out; `closeAll`. |
| `tests/notifications-http.test.js` | Spawns `server.js` with a temporary `WORLD_FILE`: 401s, the ticket flow with real SSE, preferences, subscriptions, acknowledgment through `/notices/read`, shutdown with a stream open, and persistence across a restart. |
