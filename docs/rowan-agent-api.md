# Rowan Autonomous Player: API, scopes, limits and pause

Sir Rowan Peregrine (actor `rowan`) plays the live world through a dedicated, agent-controlled account. This
page is the reference for what that account can call. Setup, token minting and scheduling are in
[rowan-agent-setup.md](rowan-agent-setup.md). The code is in `agent-access.js`; the runner is
`scripts/rowan-agent.mjs`.

## Who Rowan is in the world

- **Kind.** Rowan stays a canonical `kind:'authority'` actor, not a `player`. His actor id, purse, possessions,
  relationships, history, missions he issues, Keeper roles and the weekly Keeper office in `library.js` are
  unchanged. Turning him into a `player` would have changed how about a dozen systems treat him (crowns,
  mission issuers, the library, consent prompts, absence rules).
- **Account.** `w.accounts.rowan` is `{id:'rowan', actorId:'rowan', agent:true, chatRestricted:true, ageBand:'adult'}`.
  It has no recovery key and no browser session. It can be used only with an agent token.
- **Claimability.** `/founding-characters` lists Rowan as `autonomous`. `/join` refuses him: he is not
  claimable and his account already exists.
- **Keeper offices.** The migration records `canonicalTitles: ['Keeper of the Grand Library', 'Keeper of History']`
  and the oath `preserve-grand-library`. If the Grand Library record shows another keeper or leader, or Rowan
  is missing from its members, the migration restores the office. It adds a `keeper office restored` history
  entry with an audit note and a line in Rowan's civic journal.
- **Ordinary rules.**
  - He spends from his own purse. Travel costs food and days, and venues and couriers charge their usual fees.
  - Missions need the usual eligibility.
  - He sees only what the player views show for his location. Free text stays locked: letters use the set
    templates, and his account is `chatRestricted`.
  - He has no recorded age. As in `library.js`, `knowledge.js` and `institutions.js`, he counts as an adult in
    the society rules (letters, bonds). Systems that check `age>=18` directly still exclude him; see the open
    questions in the setup guide.
- **No double-acting.**
  - While the agent is *driving* Rowan, `rowanDailyLife` (his meals, lodging, study and wandering) stands down.
    "Driving" means a live token exists, the agent is not paused, and it acted in the last 3 game days.
  - When the agent is paused, revoked or idle, the old routine takes over again. That routine is the
    server-side fallback.
  - The Keeper's weekly office (`library.js` `rowanScholarship`, `rowan.js` `rowanTick`, `autonomy.js` `rowanCouncil`)
    stays server-driven. It acts only while Rowan is at home in the library's region and free, as before.
  - The agent token cannot reach the library's Keeper business (`POST /library`) or institution funds
    (`POST /institution`).

## Authentication

```
Authorization: Bearer rwa_<64 hex>
X-Agent-Reason: <why Rowan is doing this, at most 240 characters>   (optional; stored in his journal)
```

- Only the operator can mint tokens: `POST /operator/alpha/agent-token` (see the setup guide).
- The server stores only the token's sha256 digest, with an expiry of at most 90 days.
- Minting a new token revokes every earlier one. `{"revoke":true}` revokes them all.
- Suspending the `rowan` account (`POST /operator/alpha/account {id:'rowan', suspended:true}`) also disables
  the tokens.
- A token that is unknown, expired, revoked or suspended gets **401**.
- A valid token on any route outside its scope gets **403**. This is checked before billing webhooks, body
  parsing, operator, join and recovery routes. Refused requests are written to the journal as `denied`.

## Scope (explicit allowlist)

Everything not listed answers 403.

**Reads (GET)**, the same views any signed-in character has, scoped to Rowan:

`/state`, `/exploration`, `/map`, `/settlements`, `/travel/preview?to=`, `/travel/routes`, `/inspect?kind=&id=`,
`/settlement?place=`, `/settlement-interior?place=&building=`, `/knowledge`, `/library`, `/chronicles?q=`,
`/notices`, `/inbox`, `/atlas/live`, `/appearance`, `/wardrobe`, `/heirlooms`, `/plans`, `/world-clock`,
and the agent routes below.

**Gameplay actions (POST)**, grouped by what Rowan wants to do:

| Goal | Route and body (examples) |
|---|---|
| Explore and travel | `/personal-travel {destination: placeId}`, `/road-encounter {choice:'listen'}`. Preview first with `GET /travel/preview?to=` |
| Visit settlements and buildings | `/settlement-interior {...}` (interior actions), `/venue {action:'meal'|'lodging'|'research'}`, `/hospitality {...}` |
| Talk to NPCs | `/tavern-conversation {other}` (consent rules apply to human characters) |
| Correspond and keep bonds | `/society {system:'correspondence', action:'send', to, template, choices}` or `{action:'read', letter}`; `/society {system:'relationships', action:'befriend'|'accept'|'decline', ...}`; `/society {system:'mentorship'|'employment', ...}` |
| Buy and sell | `/trade {good, count, buy}`, `/economy {action:'lease'|'parcel'|'rentAccept'|'rentEnd'|...}` |
| Acquire property | `/property {...}` (estates, homes, production), `/enterprise {...}`, `/production-chain {...}`, `/craft-item {...}` |
| Pursue ambitions and a profession | `/career {...}`, `/livelihood {...}`, `/train {skill}`, `/equip {item}`, `/wardrobe {...}`, `/heal {method}` |
| Accept and pursue missions | `/decide {missionId, decision:'accept'|'decline', approach, soldiers:0}`, `/branch {missionId, choice}`, `/abandon {missionId}` |
| Research manuscripts | `/knowledge {...}` (study, research, write, from `knowledge.js`) and `/venue {action:'research'}` in a library or abbey |
| Housekeeping | `/notices/read {id}` |

These requests are refused even on an allowed route:

- `/society` with any other `system`, or `relationships` with `action:'preference'`;
- `/economy` with `regencyClaim` or `guildVote`.

These are never in scope:

- operator routes;
- `/account/*`, `/login`, `/logout`, `/join`, `/recover`;
- billing routes;
- `/house/*` and `/character/*` (account linking, character switching);
- `/report`, `/conversation-consent`, `/life-news-privacy`, `/alpha-life`, `/fertility-service`;
- military, war, siege, levy, politics, court, governance, taxes and rebellion;
- family grants and succession;
- `/faith`, `/sacred`, `/higher-sacred`, `/network` (intelligence);
- `/institution` and `POST /library`.

No route in scope lets Rowan send free text to anyone.

## Agent routes

### `GET /agent/context`

A compact summary for decision-making. It is built only from player views, so it reveals no more than any
player at his location would see:

```
{ day, season, paused:{paused,by,reason}, limits:{...}, usage:{thisHour,thisGameDay,goldToday,overLimitAttempts},
  self:{id,name,kind,alive,gold,food,health,learning,regionId,region,realm,titles,oath},
  location:{place,name,venue,town,journey:{to,arrives}|null,encounter:{name,kind}|null},
  nearby:{people:[contacts at his venue], places:[his own region, libraries and abbeys first], neighbouringTowns:[...]},
  obligations:{missions:[his active missions], estates:[...]}, openMissions:[dispatches he is eligible for],
  letters:{unread:[...], sent:[...]}, bonds:{bonds:[...], requests:[...]},
  keeper:{ok,titles,library:{keeper,leader,member,...}}, memory:[last 15 notes], journal:[last 10 entries] }
```

- **People.** Only `explorationMap` contacts at his venue.
- **Places.** Only his own region, plus the names of neighbouring towns, exactly as the travel screen shows them.
- **Missions.** The same eligibility filter as `/state`.
- **Never included.** Other regions' people, anyone's purse, treasuries, accounts or sessions.

### `GET /agent/status`

Pause state, effective and configured limits, usage, the token list (digest prefix, label, expiry; never the
token), the Keeper check and the scope.

### `GET /agent/memory` and `POST /agent/memory`

```
POST /agent/memory {op:'add', topic:'person'|'place'|'plan'|'ambition'|'mission'|'defect'|'other', subject?: id, text}
POST /agent/memory {op:'remove', id:'m12'}
```

- `text` holds at most 500 characters.
- At most 200 notes are kept. When full, the oldest is evicted first.
- Memory is private to Rowan and the operator. It is never shown to other players, so the players' free-text
  lock is unaffected.
- Memory stays writable while Rowan is paused.

### `GET /agent/journal?since=<seq>&limit=<1..200>`

An append-only activity log. It keeps the latest 500 entries, and each entry has a sequence number.

```
{seq, at (ISO time), day, kind, path, body (identifiers only, never free text), reason, result, goldSpent, effects}
```

Each `kind` records one type of event:

| Kind | What it records |
|---|---|
| `action` | Succeeded |
| `failed` | Refused by the game rules, with the game's message |
| `denied` | Outside the token's scope |
| `limit` | Refused or rolled back by a limit |
| `pause`, `resume` | The pause was set or lifted |
| `token` | A token was minted or revoked |
| `limits` | The operator changed the limits |
| `migration` | The migration ran |

The memoirs, chronicles and civic journal written by `library.js` and `rowan.js` stay separate, each
attributed to its own source.

### `POST /agent/pause {paused:true|false}`

- Rowan can pause himself.
- He can lift only a pause that he set. A pause set by the operator or by a limit needs the operator.
- A pause set through the environment needs a redeploy.

## Limits (all server-enforced)

| Limit | Default | Bounds | Window |
|---|---|---|---|
| `actionGold` | 20 | 0 to 500 | gold leaving the purse in one action |
| `dailyGold` | 60 | 0 to 2000 | gold leaving the purse per UTC calendar day |
| `actionsPerHour` | 12 | 0 to 120 | successful actions per clock hour (UTC) |
| `actionsPerGameDay` | 6 | 0 to 100 | successful actions per game day |

- **Setting limits.** The operator sets them with `POST /operator/alpha/agent {limits:{...}}`. Environment
  variables can only lower them further: `ROWAN_AGENT_ACTION_GOLD`, `ROWAN_AGENT_DAILY_GOLD`,
  `ROWAN_AGENT_ACTIONS_PER_HOUR`, `ROWAN_AGENT_ACTIONS_PER_GAME_DAY`.
- **How spending is measured.** Spending is the gold that actually left Rowan's purse during the action. It is
  the larger of two figures:
  - the purse's drop;
  - the sum of new conservation-ledger entries from `actor:rowan`. These are `transferGold` serials, plus the
    society-ledger `moveGold` entries to institutions that bypass `transferGold`.

  So a purchase is counted even if the same action also earns gold back.
- **Spending breach.** The action is **rolled back** and the agent is **paused** (`by:'limit'`). The answer is
  **423**, with the breach in the journal.
- **Action-count limits.** The answer is **429**. Five attempts in a row beyond the limit pause the agent
  (`by:'limit'`).
- **Server rate limit.** Agent tokens get their own request budget (300 a minute), separate from the
  per-address limit.

## Emergency pause

There are four ways to pause. While paused, every gameplay action answers **423**. Reads, `/agent/context`,
the journal and memory stay available.

1. **Operator.** `POST /operator/alpha/agent {paused:true, reason}`. Lift it with `{paused:false}`.
2. **Rowan.** `POST /agent/pause {paused:true}`.
3. **Environment.** Set `ROWAN_AGENT_PAUSED=yes` on the server. It overrides everything and cannot be lifted
   from the API.
4. **Automatic.** On a spending breach, or on repeated attempts beyond the action limits.

For a stronger stop, revoke the tokens (`POST /operator/alpha/agent-token {revoke:true}`) or suspend the account.

## Operator routes

All of these need `Authorization: Bearer $OPERATOR_SECRET`.

| Route | Purpose |
|---|---|
| `POST /operator/alpha/agent-token {days?:1..90, label?}` | Mint (and rotate). Returns `{token, id, expires, revoked}` once. |
| `POST /operator/alpha/agent-token {revoke:true}` | Revoke all agent tokens |
| `GET /operator/alpha/agent` | Status (as `/agent/status`) |
| `POST /operator/alpha/agent {paused?, reason?, limits?, migrate?:true}` | Pause or resume, set limits, re-run the idempotent migration and Keeper check |
| `GET /operator/alpha/agent-journal?since=&limit=1..500&memory=1` | Nicholas's view of the journal (and memory with `memory=1`) |

## Migration

`migrateRowanAgent(w)` runs once per world as the repair `2026-12-20-rowan-agent-account`. Like the other
startup repairs, it first writes a backup to `backups/`, and its result is recorded in `w.repairs`. It is
idempotent: a second run changes nothing. The operator can re-run it with `POST /operator/alpha/agent {migrate:true}`.

If another account already holds `rowan`, the migration leaves it in place and reports it for operator review
rather than taking it over.
