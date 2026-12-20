# Development ledger — Phase III: The Living World

The durable record of what is done, active and queued. It is updated after each integration.
`continuation.json` holds the machine-readable copy.

Status words:
- **implemented**: the code is on a branch;
- **tested**: automated tests and browser checks pass;
- **deployed**: live on the private alpha;
- **proposed**: not yet built.

## Deployed (private alpha)

| Version | Commit | What |
|---|---|---|
| integration-ui 0.40.48 | 56d074d | Overnight merges: library, battle, heirlooms, atlas movers, economy fixes, settlements, characters, Westmark round 3, ambitions |
| integration-ui 0.40.49 | a56fa02 | The property picker offers only property still for sale (NPC ambitions buy homes); the tour counts baked buildings |

Live world: there have been no resets. Day 17 began at about 15:47Z on 2026-12-20, with no clock failures. The day counter carried on across every deploy.

## Merged, awaiting deploy (combined test run and full desktop/phone tours in progress)

| Merge | What | Branch tests |
|---|---|---|
| 6a25733 + 7960585 | Westmark round 5: heap regression, baked evening light, sky, water, density, schedule-true people, contextual interaction | P1 | iron-oath-wt-westmark / westmark-round5 | RunPod renders |
| 6f87c3e (fix) | Town encounters were hidden by an inline `//` comment (since c7529ea); the tour now views your own town | 57/57 tour steps |
| 0621778 | P0 password sign-in, operator setup links, character selection, sign out everywhere, optional recovery keys | 556/556 |
| 5ebca68 | Real-world notifications: SSE, Web Push (no new service), preferences, quiet hours, queue, delivery records | P1 | iron-oath-wt-auth / phase3-notifications | Email and SMS transports disabled pending Nicholas |
| Tactical warfare round 2: commanders, terrain, sieges, standing orders, NPC battles through the tactical engine, heirloom records | P1 | iron-oath-wt-battle / phase3-tactical | |
| 519b17d 
## Active assignments (isolated worktrees)

| Workstream | Priority | Worktree / branch | Notes |
|---|---|---|---|
| Westmark round 5: heap regression, baked evening light, sky, water, density, schedule-true people, contextual interaction | P1 | iron-oath-wt-westmark / westmark-round5 | RunPod renders |
| Right of Absence and Law of the Displaced Crown | P1 | iron-oath-wt-library / phase3-absence | |
| Economic audit, catalogue and economies of scale | P1 | iron-oath-wt-economy / phase3-economy | |
| Real-world notifications: SSE, Web Push (no new service), preferences, quiet hours, queue, delivery records | P1 | iron-oath-wt-auth / phase3-notifications | Email and SMS transports disabled pending Nicholas |
| Tactical warfare round 2: commanders, terrain, sieges, standing orders, NPC battles through the tactical engine, heirloom records | P1 | iron-oath-wt-battle / phase3-tactical | |

## Completed (not runtime)

- **TECH-ACQ-013** (bd19336, merged 8d12845): `docs/technology-acquisition-review.md` covers 44 candidates and its own top ten. It found no case for an engine migration.

## Technology adoption decisions (from TECH-ACQ-013)

| Candidate | Decision | Why |
|---|---|---|
| MapLibre built-ins: symbol collision, clustering, feature-state, hillshade, sky, line-gradient | **Adopt now** (atlas round 2) | Already a dependency; free; fixes the phone label overlap |
| Phaser 4 built-ins: Filters/post-FX, Lights, render textures, Curves/Path | **Adopt now** (Westmark round 4) | Already a dependency; the cheapest route to the Merlin-style lighting |
| Server-Sent Events (`EventSource`) | **Adopt** in the notifications workstream | Built into the browser and Node; polling stays as the fallback |
| Web Push | **Adopt.** Prefer VAPID plus aes128gcm on built-in `node:crypto`. The `web-push` npm package (MPL-2.0) is acceptable if the hand-rolled version proves fragile | No cost; iOS delivers only to Home Screen web apps |
| Email through an HTTPS API (e.g. the Resend free tier) | **Needs Nicholas** (sign-up and DNS) | Railway blocks outbound SMTP on Hobby plans, so an SMTP reset would fail silently |
| Playwright MCP / Chrome DevTools MCP for Rowan's browser testing | **Adopt** for local, isolated QA only; never exposed remotely without Nicholas | Apache-2.0 / BSD-3 |
| Tracery (chronicles, rumours, letters) | **Adopt** when chronicles are next touched | Apache-2.0; server-side only, so the free-text lock is unaffected |
| Armoria (heraldry) | **Adapt.** MIT code, CC0 charges only; WappenWiki charges blocked (non-commercial) | Saves 8–15 days |
| MPFB2 plus the Quaternius animation library; building_tools; ez-tree | **Longer term**, baked on RunPod | CC0/MIT outputs; the GPL tools never ship in the game |
| Merlin model set | **Already safe.** Approval takes a model's licence only from an allowlist of exact checkpoint names; unknown models are blocked. All 10 live images are FLUX.1-schnell (Apache-2.0) | FLUX dev-family and RMBG-2.0 are non-commercial |
| TRELLIS, Hunyuan3D, LPC sprites, Colyseus/Yjs, Yarn Spinner | **Rejected** | Licence restrictions or a poor fit for our authoritative server |

## Queue (in order; started as capacity frees up)

1. *(Notifications: now active, see above.)*
2. *(Rowan inhabitant and playtest agent: now active, see above.)*
4. **Exploration-first settlements, phase 2:**
   - NPC schedules shown in their actual graphical locations;
   - walkable interiors;
   - graphical markets, workshops and courts;
   - visible prosperity, damage and seasons.

   Starts after Westmark round 4 lands, then rolls out to the other kingdoms.
5. **Atlas phase 3:**
   - continuous zoom into settlements;
   - siege effects;
   - contextual actions;
   - historical ownership.

   Starts after round 2.
6. *(Tactical round 2: now active, see above.)*

   Waits for TECH-ACQ-013 so we don't build infrastructure that a library already provides.
7. **TECH-ACQ-013 adoption:** adopt only commercially compatible, lightweight wins; escalate the rest.

## Resource rules (8 GB Mac)

- Every browser capture, benchmark and full test run goes through `scripts/heavy.sh`: one at a time, gated on load.
- Blender rendering runs on RunPod (`docs/remote-rendering.md`).
- The tour script stops its own Chrome and server on exit. Worker agents must kill only the processes they started.

## Blockers and decisions for Nicholas

- **Rowan:** set his token and schedule (docs/rowan-agent-setup.md). Does he get a canonical age? Does he count as present for Right of Absence while the agent is driving him?
- **Atlas:** phone fps measured 17–19 under heavy load during zoom and pan, against a bar of 20. Re-measure on a quiet machine or a real phone.

- **Login recovery:** run `scripts/operator-login-setup.mjs` with the operator secret once the authentication work is deployed. Claude has no operator secret or Railway access.
- **Email delivery:** no authorised provider exists. Choose one, or accept Web Push plus in-game mail only.
- **Economy decisions:** eight are pending (listed in continuation.json → overnight).
- **NPC claims against canonical crowns:** currently switched off pending Nicholas's decision.
- **McCray repair:** awaiting Nicholas's live acceptance.
- **Rowan's MCP connector:** needs a refresh to show the new review tools.
