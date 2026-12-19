# Gameplay integration audit — private alpha v0.40 (atlas-001)

Date: 2026-12-18. Branch: `atlas-interactive-v0.40` (isolated worktree off `rowan-chat-development`).
Method: module reachability analysis, route-to-frontend tracing, `/state` inspection, in-process simulation
(10–30 days, 600 NPCs) and **real browser play** in headless Chrome against an isolated local server
(temporary world file, no billing, no hosted services). The browser playtest is reproducible:

```
node scripts/browser-playtest.mjs --out /tmp/playtest           # phone viewport 390x844
node scripts/browser-playtest.mjs --width 1280 --height 800      # desktop
```

It creates a character through the join form, then plays economic, military, mission, political and
family loops by clicking the same controls a player uses, advancing days with an operator-only QA clock
(`POST /operator/alpha/advance`, enabled only with `ALPHA_QA_CLOCK=yes` and `OPERATOR_SECRET`).
Each step is reported as **pass**, **fail**, or **refused** (control reachable, game rules declined it).

Results on the final build: phone 390x844 — 32 pass, 3 refused, 0 fail (35 steps); desktop 1280x800 (earlier 27-step build) — 24 pass, 3 refused, 0 fail. Refused: succession claim (no bloodline), court appointment (not a lord), marriage proposal (partner ineligible).

The earlier blocker "Chromium ERR_BLOCKED_BY_ADMINISTRATOR on loopback" did not occur on this machine:
headless Chrome reached the local server normally.

## Why the game felt empty — root causes (evidence)

| # | Finding | Evidence | Status |
|---|---|---|---|
| 1 | **NPCs never recruit, march, trade or besiege.** Outside McCray's defence campaign (which needs an enemy that never appears), no NPC code calls `recruit`, `openRoute` or `march`. | 30-day, 600-NPC soak: 0 soldiers world-wide, 0 trade routes, 0 marches, 0 sieges, 0 campaigns, 0 wars; region owners unchanged. | **Open — needs Nicholas's decision** (changes NPC autonomy and economy balance). Atlas activity and dynamic borders are wired and show player activity today. |
| 2 | **Missions almost never reached players.** Every mission is targeted at one actor; `contextualOffers` scanned a random 24-of-~680 window, so a player was considered ~3.5% of days. | Simulation: 0 offers to a player in 14 days; 31 Ashford missions all targeted at NPCs. | **Fixed** (`scale.js`): players are considered first each day; NPC offers unchanged (298 vs 298). A player now has a dispatch from day 1. |
| 3 | **Rate limiter stopped normal play.** 60 requests/min per IP counted every static asset and map image; one page load + map ≈ 10 requests, each action ≈ 2. | Playtest hit `too many requests` after ~12 actions; all later actions failed. | **Fixed**: static/atlas assets use a separate 600/min bucket; the API limit is unchanged. |
| 4 | **Day 0 has nothing to do.** Missions, harvests, caravans and campaigns resolve only on `tick`, which runs hourly with `RUN_CLOCK=yes`. | `/state` at join: `missions: []`, `day: 0`. | Mitigated by #2 and the guide; pacing of the real clock is a design decision. |
| 5 | **Mechanics required internal ids.** Buying property, garrisons, court appointments and some family actions asked players to type ids such as `region-1-p0-c0-f0`. | Campaigns page placeholder "Fortress or property location ID". | **Fixed** for text inputs (pickers of real places/people; atlas "Buy a home here"). `prompt()`-based "Property ID / Heir ID / Building ID" dialogs remain. |
| 6 | **Consequences were invisible.** The chronicle lists only mission journal entries; caravan sales, marches and purchases left no trace. | After 5 days of activity the chronicle was empty. | **Fixed (UI)**: "Since your last look" feed diffs successive states (gold, provisions, soldiers, location, caravans, missions, property) and shows regional reports. |
| 7 | **Empty and raw pages.** 14 pages showed only a heading; several showed `{}`, raw JSON, `undefined` or `region-1`; Daily life listed 792 places (87,000 characters on a phone). | Browser crawl of every page as a new character. | **Fixed**: empty-state guidance per page, readable values, long lists collapsed. Playtest asserts no raw JSON/`undefined` on any page. |
| 8 | **14 player routes had no controls.** | Route-to-frontend trace. | Connected: battle, demobilize, production chain, crafting, institutions, livelihood, family grants, population policy, weather ritual. Left without UI by policy: inbox/report (free text locked until age assurance), fertility services, billing plans. |
| 9 | `/state` built `institutions` twice; the dead first copy called `Object.values(w.institutions)` and could throw on an old save. | Code read. | **Fixed** (the surviving key is unchanged). |

## Feature status

Legend — **Playable**: verified by clicking through the browser with the expected state change.
**Partial**: controls exist and are reachable, but the loop is gated, refused for a new player, or not yet
browser-verified. **Inaccessible**: no usable player path. Backend-only work is never counted as playable.

### Genuinely playable (browser-verified, phone and desktop viewports)
- Character creation from the join form; recovery-key dialog.
- **World atlas (now the default map)**: illustrated terrain, ownership-driven realm/region/province
  borders, realm labels, settlement search, layer toggles, full screen, classic map as fallback.
- Atlas contextual actions: send a caravan to a neighbouring realm, travel to a local place, buy property
  at a local village/holding (march/siege/attack appear when eligible — rules verified by unit tests).
- Market buy and sell; caravan dispatch → sold at destination after days pass (gold and provisions change).
- Production chain: buy goods into trade stock.
- Professions: join merchant.
- Property: buy a home from a list of real local places.
- Missions: receive a royal dispatch, accept with an attemptable approach, mission becomes active and resolves after days pass (success/failure), chronicle records both.
- Training a skill (gold spent), choosing a faith, joining the artisan profession and crafting an item.
- Military: recruit a levy, march to a neighbouring realm, own army shown marching on the live atlas, arrival after days.
- Family: create a descendant (named via dialog).
- Consequences feed and the "What can I do now?" guide.

### Partially integrated
- **Battle** (UI added): no hostile army ever exists (finding #1), so a new player cannot fight.
- **Sieges and war**: war needs a region ruler; sieges need 20 soldiers and war — unreachable for a new player.
- **Marriage**: courtship is opt-in (intended safeguard); proposals are refused unless the partner is eligible, and the UI cannot show which contacts are eligible.
- **Succession claims**: offered for all six realms; refused without a bloodline claim ("no eligible bloodline claim").
- **Court offices / diplomacy**: refused for non-lords ("appointment unauthorized"); notes now explain.
- **Fealty**: the offer is accepted silently; the resulting relationship was not verified within the playtest window.
- **Institutions, crafting, livelihood contracts**: controls added; founding/crafting need an active profession and were not browser-verified; contract offers need NPC professions, which `/state` does not expose.
- **Lordship pages** (governance, estates, tax, population programmes, realm management): reachable only by rulers; not verified in the browser.
- **Feasts, companion adoption, library patronage**: pressed in the browser without error, but no state change was confirmed (the dinner changed neither gold nor hospitality records) — effect unverified.
- **Fleets, naval, intelligence, sacred studies**: buttons render; outcomes not browser-verified this session.
- **Consequences feed**: reports gold/provision changes but not their cause; server-side journaling would allow "Gold -10 for training".
- **Inheritance settlement, workshop establishment**: still use `prompt()` for internal ids.
- **Login persistence**: the session token is in `sessionStorage`; a new tab or browser restart requires the recovery key (queued as `auth-002`).

### Inaccessible or deliberately unexposed
- Fertility services: NPCs only offer to NPCs; players can only answer offers from other players.
- Player inbox and message reporting: free text stays locked until age assurance is verified (AGENTS.md).
- `character-voice.js`, `voice-policy.js`: unreachable from the server; voice chat is out of scope (AGENTS.md).
- Billing plans: shown as text only; no live billing (AGENTS.md).
- Location art: requires `MERLIN_ART_ROOT`; otherwise 404.

## Atlas implementation notes
- `atlas-live.js` is read-only: a test asserts the serialized world is identical before and after `liveActivity`.
- Canonical coordinates are unchanged; visual positions are the existing `visualSettlement`. Cached `/map`
  geometry is asserted identical to the uncached computation.
- Fog of war: armies and caravans appear only in observed regions; enemy strength is shown as band/company/host,
  exact only for your own army; commanders under 18 are never named.
- The atlas downloads nothing until the Map page is first opened (asserted in the playtest).
- Mobile: PNG raster sized to the screen (632 KB at phone width vs 4.5 MB raw), rivers-only terrain (10 KB vs
  3.7 MB), gzip on `/map` (1.29 MB → 370 KB), warm `/map` 272 ms → 15 ms, one persistent map across re-renders,
  polling paused when the tab or map is hidden, cooperative gestures on touch, 40–44 px touch targets.
- Known limits: terrain raster softens above zoom 8 (max zoom capped at 9); first PNG request for a width
  costs 0.6–2.3 s of server CPU and is then cached; settlement labels are search/popup based (no glyph server).

## Recommended next steps (in priority order)
1. Decide NPC military and commerce autonomy (finding #1). A conservative option uses only existing functions:
   lords keep small garrisons with `recruit`, merchants run `openRoute` caravans within their means. This
   would populate the atlas, markets and battle loop, but changes balance, so it needs explicit approval.
2. `auth-002` (persistent login) — the session loss on a new tab is the most visible remaining friction.
3. Expose eligibility to the client (marriage partners, claim basis, NPC professions) so refused controls can be hidden or explained before pressing.
4. Replace remaining `prompt()` id entry (inheritance settlement, workshops) with pickers.
5. Journal player actions (trade, war, property) server-side so the chronicle persists across devices.

## Follow-up: alpha screenshot fixes (atlas-003, partial)
Seamless ocean (sea-only edge feathering, land pixels tested unchanged), whole continent visible on phones,
compact phone toolbar, less gridlike borders (every holding still inside its own realm), smoothed rivers,
minor roads only at local zoom, stale "Day 0" fixed, and a "the realms are quiet" legend that separates
inactivity from fog of war. Before/after screenshots: `docs/screenshots/atlas-003/`. Not done: forest
repetition and high-zoom softness (procedural raster; art-004), and the deployed clock could not be inspected.
