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

## Active assignments (isolated worktrees)

| Workstream | Priority | Worktree / branch | Notes |
|---|---|---|---|
| Authentication: password login, operator-assisted recovery, character selection | P0 | iron-oath-wt-auth / auth-login | No email provider exists, so reset is by signed-in change, recovery key or an operator one-time link |
| Westmark round 4: lighting, haze, ground, density, materials, against the Merlin references | P1 | iron-oath-wt-westmark / westmark-round4 | Blender renders on RunPod |
| Atlas round 2: phone labels, sea-lane fleets, mover verification, hillshade, seasons | P1 | iron-oath-wt-atlas / atlas-round2 | |
| Right of Absence and Law of the Displaced Crown | P1 | iron-oath-wt-library / phase3-absence | |
| Economic audit, catalogue and economies of scale | P1 | iron-oath-wt-economy / phase3-economy | |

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

1. **Real-world notifications:** SSE `/events`, Web Push/VAPID, a delivery queue, preferences, quiet hours and delivery records. Waits for the authentication merge.
   - Email has no authorised provider in the code or environment, so Nicholas decides (TECH-ACQ-013 §1.7).
   - SMS needs a cost approval.
2. **Rowan as a living inhabitant:** travel, visits, correspondence, finances, commissions and memoirs.
   - Verify Keeper of History and repair it with an idempotent migration if needed.
   - Must follow ordinary rules: no free wealth and no privileged knowledge.
3. **Rowan browser playtest agent:** drives the real graphical interface on isolated test worlds only. It stays separate from the in-world Rowan.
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
6. **Tactical warfare round 2:**
   - recognisable commanders;
   - standing orders;
   - autonomous NPC campaigns;
   - siege warfare;
   - visible troop identity.

   Waits for TECH-ACQ-013 so we don't build infrastructure that a library already provides.
7. **TECH-ACQ-013 adoption:** adopt only commercially compatible, lightweight wins; escalate the rest.

## Resource rules (8 GB Mac)

- Every browser capture, benchmark and full test run goes through `scripts/heavy.sh`: one at a time, gated on load.
- Blender rendering runs on RunPod (`docs/remote-rendering.md`).
- The tour script stops its own Chrome and server on exit. Worker agents must kill only the processes they started.

## Blockers and decisions for Nicholas

- **Login recovery:** run `scripts/operator-login-setup.mjs` with the operator secret once the authentication work is deployed. Claude has no operator secret or Railway access.
- **Email delivery:** no authorised provider exists. Choose one, or accept Web Push plus in-game mail only.
- **Economy decisions:** eight are pending (listed in continuation.json → overnight).
- **NPC claims against canonical crowns:** currently switched off pending Nicholas's decision.
- **McCray repair:** awaiting Nicholas's live acceptance.
- **Rowan's MCP connector:** needs a refresh to show the new review tools.
